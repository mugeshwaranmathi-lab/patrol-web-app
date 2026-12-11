const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');
const { hashPassword } = require('./auth');

const DATA_DIR = path.join(__dirname, '..', 'data');
const LOCAL_STORE_PATH = path.join(DATA_DIR, 'patrol_store.json');
const SCHEMA_PATH = path.join(__dirname, '..', 'supabase', 'schema.sql');

const DEFAULT_SUPABASE_HOST = process.env.SUPABASE_DB_HOST || 'db.dbhkvblvlqladakbnzdk.supabase.co';
const DEFAULT_SUPABASE_POOLER_HOST = process.env.SUPABASE_POOLER_HOST || 'aws-0-ap-northeast-1.pooler.supabase.com';
const DEFAULT_SUPABASE_PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'dbhkvblvlqladakbnzdk';
const DEFAULT_SUPABASE_PORT = Number(process.env.SUPABASE_DB_PORT || 5432);
const DEFAULT_SUPABASE_USER = process.env.SUPABASE_DB_USER || 'postgres';
const DEFAULT_SUPABASE_DB = process.env.SUPABASE_DB_NAME || 'postgres';

const DEFAULT_CHECKPOINTS = [
  { pointNo: '01', qrCode: 'PT-01', locationName: 'Main Gate — Entrance Security', sortOrder: 1, active: true },
  { pointNo: '02', qrCode: 'PT-02', locationName: 'North Perimeter Fence', sortOrder: 2, active: true },
  { pointNo: '03', qrCode: 'PT-03', locationName: 'Generator & Utility Room', sortOrder: 3, active: true },
  { pointNo: '04', qrCode: 'PT-04', locationName: 'Warehouse Loading Bay', sortOrder: 4, active: true },
  { pointNo: '05', qrCode: 'PT-05', locationName: 'South Parking Deck', sortOrder: 5, active: true },
  { pointNo: '06', qrCode: 'PT-06', locationName: 'Back Gate — Rear Exit', sortOrder: 6, active: true }
];

function buildDefaultOfficers() {
  return [
    {
      userId: 'OFF-101',
      officerName: 'Officer Mugeshwaran',
      passwordHash: hashPassword('patrol123'),
      role: 'officer',
      active: true,
      createdAt: new Date().toISOString()
    },
    {
      userId: 'OFF-102',
      officerName: 'Officer Ravi Kumar',
      passwordHash: hashPassword('patrol123'),
      role: 'officer',
      active: true,
      createdAt: new Date().toISOString()
    },
    {
      userId: 'SUP-01',
      officerName: 'Supervisor Admin',
      passwordHash: hashPassword('admin123'),
      role: 'supervisor',
      active: true,
      createdAt: new Date().toISOString()
    }
  ];
}

function normalizePointNo(raw) {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned) return '';
  const match = cleaned.match(/^(?:PT-|POINT\s*#?|P)?0*(\d+)$/i);
  if (match) {
    const num = parseInt(match[1], 10);
    return num < 10 ? `0${num}` : String(num);
  }
  return cleaned;
}

function getPostgresCandidates() {
  const candidates = [];
  const rawUrl = (process.env.DATABASE_URL || '').trim();
  if (rawUrl && !rawUrl.includes('[YOUR-DATABASE-PASSWORD]')) {
    candidates.push({ label: 'DATABASE_URL', connectionString: rawUrl });
  }
  const password = (process.env.SUPABASE_DB_PASSWORD || '').trim();
  if (password) {
    // Prefer IPv4 Session Pooler (works in both IPv4-only and dual-stack environments), then direct host
    candidates.push({
      label: `${DEFAULT_SUPABASE_POOLER_HOST} (Supabase Session Pooler)`,
      connectionString: `postgresql://${encodeURIComponent(`${DEFAULT_SUPABASE_USER}.${DEFAULT_SUPABASE_PROJECT_REF}`)}:${encodeURIComponent(password)}@${DEFAULT_SUPABASE_POOLER_HOST}:${DEFAULT_SUPABASE_PORT}/${encodeURIComponent(DEFAULT_SUPABASE_DB)}`
    });
    candidates.push({
      label: `${DEFAULT_SUPABASE_HOST} (Direct)`,
      connectionString: `postgresql://${encodeURIComponent(DEFAULT_SUPABASE_USER)}:${encodeURIComponent(password)}@${DEFAULT_SUPABASE_HOST}:${DEFAULT_SUPABASE_PORT}/${encodeURIComponent(DEFAULT_SUPABASE_DB)}`
    });
  }
  return candidates;
}

class PatrolDatabase {
  constructor() {
    this.mode = 'initializing';
    this.pool = null;
    this.dbError = null;
    this.supabaseHost = DEFAULT_SUPABASE_HOST;
    this.localData = null;
  }

  async init() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this._loadLocalStore();

    const candidates = getPostgresCandidates();
    if (candidates.length > 0) {
      let lastErr = null;
      for (const candidate of candidates) {
        let pool;
        try {
          pool = new Pool({
            connectionString: candidate.connectionString,
            ssl: { rejectUnauthorized: false },
            connectionTimeoutMillis: 8000,
            idleTimeoutMillis: 30000
          });
          await pool.query('SELECT 1');
          const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
          await pool.query(schemaSql);
          this.pool = pool;
          this.mode = 'supabase_postgres';
          this.dbError = null;
          this.supabaseHost = candidate.label;
          await this._seedPostgresIfEmpty();
          await this._migrateLocalToPostgres();
          console.log(`[DB] Connected to Supabase PostgreSQL via ${candidate.label}`);
          return;
        } catch (err) {
          lastErr = err.message || String(err);
          if (pool) {
            try { await pool.end(); } catch {}
          }
        }
      }
      this.dbError = lastErr;
      console.warn(`[DB] Supabase PostgreSQL unavailable (${this.dbError}); using online server local store.`);
    } else {
      this.dbError = 'SUPABASE_DB_PASSWORD not configured yet';
    }

    this.mode = 'local_online_store';
    console.log(`[DB] Running on online server store (${LOCAL_STORE_PATH}); Supabase ready for ${this.supabaseHost}`);
  }

  getStatus() {
    return {
      mode: this.mode,
      supabaseHost: this.supabaseHost,
      connectedToSupabase: this.mode === 'supabase_postgres',
      note: this.mode === 'supabase_postgres'
        ? `Connected to Supabase PostgreSQL (${this.supabaseHost})`
        : 'Running on online server database (ready for Supabase password)'
    };
  }

  _loadLocalStore() {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      try {
        this.localData = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, 'utf8'));
      } catch {
        this.localData = null;
      }
    }
    if (!this.localData) {
      this.localData = {
        officers: buildDefaultOfficers(),
        checkpoints: DEFAULT_CHECKPOINTS.map((c) => ({ ...c, createdAt: new Date().toISOString() })),
        sessions: [],
        entries: []
      };
      this._saveLocalStore();
    }
  }

  _saveLocalStore() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${LOCAL_STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.localData, null, 2), 'utf8');
    fs.renameSync(tmpPath, LOCAL_STORE_PATH);
  }

  async _seedPostgresIfEmpty() {
    const officerCount = await this.pool.query('SELECT COUNT(*)::int AS count FROM patrol_officers');
    if (officerCount.rows[0].count === 0) {
      for (const o of this.localData.officers) {
        await this.pool.query(
          `INSERT INTO patrol_officers (user_id, officer_name, password_hash, role, active)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (user_id) DO NOTHING`,
          [o.userId, o.officerName, o.passwordHash, o.role, o.active]
        );
      }
    }
    const cpCount = await this.pool.query('SELECT COUNT(*)::int AS count FROM patrol_checkpoints');
    if (cpCount.rows[0].count === 0) {
      for (const c of this.localData.checkpoints) {
        await this.pool.query(
          `INSERT INTO patrol_checkpoints (point_no, qr_code, location_name, sort_order, active)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (point_no) DO NOTHING`,
          [c.pointNo, c.qrCode, c.locationName, c.sortOrder, c.active]
        );
      }
    }
  }

  async _migrateLocalToPostgres() {
    if (!this.pool || !this.localData) return;
    for (const s of this.localData.sessions) {
      await this.pool.query(
        `INSERT INTO patrol_sessions
          (id, patrol_date, officer_id, officer_name, started_at, completed_at, total_duration_sec, points_completed, status, drive_synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO NOTHING`,
        [
          s.id, s.patrolDate, s.officerId, s.officerName, s.startedAt,
          s.completedAt || null, s.totalDurationSec || 0, s.pointsCompleted || 0,
          s.status || 'in_progress', s.driveSyncedAt || null
        ]
      );
    }
    for (const e of this.localData.entries) {
      await this.pool.query(
        `INSERT INTO patrol_point_entries
          (id, session_id, patrol_date, officer_id, officer_name, point_no, scan_location, entry_method, qr_payload,
           opened_at, submitted_at, point_duration_sec, inspection_duration_sec, elapsed_from_start_sec,
           status, remarks, media_type, media_filename, media_local_url, media_drive_id, media_drive_url, drive_synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         ON CONFLICT (id) DO NOTHING`,
        [
          e.id, e.sessionId, e.patrolDate, e.officerId, e.officerName, e.pointNo, e.scanLocation,
          e.entryMethod, e.qrPayload || null, e.openedAt, e.submittedAt,
          e.pointDurationSec || 0, e.inspectionDurationSec || 0, e.elapsedFromStartSec || 0,
          e.status || 'completed', e.remarks || '', e.mediaType || null, e.mediaFilename || null,
          e.mediaLocalUrl || null, e.mediaDriveId || null, e.mediaDriveUrl || null, e.driveSyncedAt || null
        ]
      );
    }
  }

  // ---- Officers ----
  async getOfficers() {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT user_id, officer_name, role, active, created_at FROM patrol_officers ORDER BY user_id ASC'
      );
      return rows.map((r) => ({
        userId: r.user_id,
        officerName: r.officer_name,
        role: r.role,
        active: r.active,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      }));
    }
    return this.localData.officers.map(({ passwordHash, ...rest }) => rest);
  }

  async getOfficerById(userId) {
    const target = String(userId || '').trim().toUpperCase();
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT user_id, officer_name, password_hash, role, active, created_at FROM patrol_officers WHERE UPPER(user_id) = $1',
        [target]
      );
      if (!rows[0]) return null;
      const r = rows[0];
      return {
        userId: r.user_id,
        officerName: r.officer_name,
        passwordHash: r.password_hash,
        role: r.role,
        active: r.active,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      };
    }
    return this.localData.officers.find((o) => o.userId.toUpperCase() === target) || null;
  }

  async createOfficer({ userId, officerName, passwordHash, role = 'officer' }) {
    const cleanId = String(userId || '').trim().toUpperCase();
    const cleanName = String(officerName || '').trim();
    const cleanRole = role === 'supervisor' ? 'supervisor' : 'officer';
    const createdAt = new Date().toISOString();

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO patrol_officers (user_id, officer_name, password_hash, role, active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [cleanId, cleanName, passwordHash, cleanRole]
      );
    } else {
      if (this.localData.officers.some((o) => o.userId.toUpperCase() === cleanId)) {
        throw new Error(`Officer USER ID "${cleanId}" already exists.`);
      }
      this.localData.officers.push({
        userId: cleanId,
        officerName: cleanName,
        passwordHash,
        role: cleanRole,
        active: true,
        createdAt
      });
      this._saveLocalStore();
    }
    return { userId: cleanId, officerName: cleanName, role: cleanRole, active: true, createdAt };
  }

  // ---- Checkpoints ----
  async getCheckpoints() {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT point_no, qr_code, location_name, sort_order, active, created_at FROM patrol_checkpoints WHERE active = TRUE ORDER BY sort_order ASC, point_no ASC'
      );
      return rows.map((r) => ({
        pointNo: r.point_no,
        qrCode: r.qr_code,
        locationName: r.location_name,
        sortOrder: r.sort_order,
        active: r.active,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      }));
    }
    return [...this.localData.checkpoints]
      .filter((c) => c.active !== false)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.pointNo.localeCompare(b.pointNo));
  }

  async findCheckpoint(rawInput) {
    const checkpoints = await this.getCheckpoints();
    const rawStr = String(rawInput || '').trim();
    if (!rawStr) return null;

    // Support JSON QR payload like {"pointNo":"01","location":"Main Gate"}
    if (rawStr.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawStr);
        const pNo = normalizePointNo(parsed.pointNo || parsed.point || parsed.id || parsed.code);
        const matched = checkpoints.find((c) => c.pointNo === pNo || c.qrCode.toUpperCase() === String(parsed.qrCode || '').toUpperCase());
        if (matched) return matched;
        if (pNo) {
          return {
            pointNo: pNo,
            qrCode: parsed.qrCode || `PT-${pNo}`,
            locationName: parsed.location || parsed.locationName || `Point ${pNo}`,
            customFromQr: true
          };
        }
      } catch {
        // Fall through to plain string matching
      }
    }

    const upper = rawStr.toUpperCase();
    const normalized = normalizePointNo(rawStr);
    const matched = checkpoints.find(
      (c) => c.qrCode.toUpperCase() === upper || c.pointNo === normalized || `POINT ${c.pointNo}` === upper
    );
    return matched || null;
  }

  async upsertCheckpoint({ pointNo, locationName }) {
    const pNo = normalizePointNo(pointNo);
    const qrCode = `PT-${pNo}`;
    const cleanLocation = String(locationName || '').trim();
    const numericOrder = Number.isFinite(parseInt(pNo, 10)) ? parseInt(pNo, 10) : 99;

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO patrol_checkpoints (point_no, qr_code, location_name, sort_order, active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (point_no) DO UPDATE
           SET location_name = EXCLUDED.location_name, qr_code = EXCLUDED.qr_code, active = TRUE`,
        [pNo, qrCode, cleanLocation, numericOrder]
      );
    } else {
      const idx = this.localData.checkpoints.findIndex((c) => c.pointNo === pNo);
      if (idx >= 0) {
        this.localData.checkpoints[idx] = {
          ...this.localData.checkpoints[idx],
          qrCode,
          locationName: cleanLocation,
          active: true
        };
      } else {
        this.localData.checkpoints.push({
          pointNo: pNo,
          qrCode,
          locationName: cleanLocation,
          sortOrder: numericOrder,
          active: true,
          createdAt: new Date().toISOString()
        });
      }
      this._saveLocalStore();
    }
    return { pointNo: pNo, qrCode, locationName: cleanLocation, sortOrder: numericOrder, active: true };
  }

  // ---- Sessions ----
  _mapSessionRow(r) {
    return {
      id: r.id,
      patrolDate: r.patrol_date,
      officerId: r.officer_id,
      officerName: r.officer_name,
      startedAt: r.started_at instanceof Date ? r.started_at.toISOString() : r.started_at,
      completedAt: r.completed_at instanceof Date ? r.completed_at.toISOString() : r.completed_at,
      totalDurationSec: Number(r.total_duration_sec || 0),
      pointsCompleted: Number(r.points_completed || 0),
      status: r.status,
      driveSyncedAt: r.drive_synced_at instanceof Date ? r.drive_synced_at.toISOString() : r.drive_synced_at
    };
  }

  _mapEntryRow(r) {
    return {
      id: r.id,
      sessionId: r.session_id,
      patrolDate: r.patrol_date,
      officerId: r.officer_id,
      officerName: r.officer_name,
      pointNo: r.point_no,
      scanLocation: r.scan_location,
      entryMethod: r.entry_method,
      qrPayload: r.qr_payload,
      openedAt: r.opened_at instanceof Date ? r.opened_at.toISOString() : r.opened_at,
      submittedAt: r.submitted_at instanceof Date ? r.submitted_at.toISOString() : r.submitted_at,
      pointDurationSec: Number(r.point_duration_sec || 0),
      inspectionDurationSec: Number(r.inspection_duration_sec || 0),
      elapsedFromStartSec: Number(r.elapsed_from_start_sec || 0),
      status: r.status,
      remarks: r.remarks || '',
      mediaType: r.media_type,
      mediaFilename: r.media_filename,
      mediaLocalUrl: r.media_local_url,
      mediaDriveId: r.media_drive_id,
      mediaDriveUrl: r.media_drive_url,
      driveSyncedAt: r.drive_synced_at instanceof Date ? r.drive_synced_at.toISOString() : r.drive_synced_at
    };
  }

  async getActiveSessionForOfficer(officerId) {
    if (this.pool) {
      const { rows } = await this.pool.query(
        `SELECT * FROM patrol_sessions WHERE officer_id = $1 AND status = 'in_progress' ORDER BY started_at DESC LIMIT 1`,
        [officerId]
      );
      return rows[0] ? this._mapSessionRow(rows[0]) : null;
    }
    const found = this.localData.sessions
      .filter((s) => s.officerId === officerId && s.status === 'in_progress')
      .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    return found[0] || null;
  }

  async getSessionById(sessionId) {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT * FROM patrol_sessions WHERE id = $1', [sessionId]);
      return rows[0] ? this._mapSessionRow(rows[0]) : null;
    }
    return this.localData.sessions.find((s) => s.id === sessionId) || null;
  }

  async startSession({ officerId, officerName, startedAt, patrolDate }) {
    const id = `PTR-${patrolDate.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const session = {
      id,
      patrolDate,
      officerId,
      officerName,
      startedAt,
      completedAt: null,
      totalDurationSec: 0,
      pointsCompleted: 0,
      status: 'in_progress',
      driveSyncedAt: null
    };
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO patrol_sessions
          (id, patrol_date, officer_id, officer_name, started_at, completed_at, total_duration_sec, points_completed, status)
         VALUES ($1,$2,$3,$4,$5,NULL,0,0,'in_progress')`,
        [session.id, session.patrolDate, session.officerId, session.officerName, session.startedAt]
      );
    } else {
      this.localData.sessions.push(session);
      this._saveLocalStore();
    }
    return session;
  }

  async getEntriesForSession(sessionId) {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT * FROM patrol_point_entries WHERE session_id = $1 ORDER BY submitted_at ASC',
        [sessionId]
      );
      return rows.map((r) => this._mapEntryRow(r));
    }
    return this.localData.entries
      .filter((e) => e.sessionId === sessionId)
      .sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
  }

  async createPointEntry(entryData) {
    const id = `ENT-${entryData.patrolDate.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const entry = {
      id,
      ...entryData,
      status: 'completed',
      driveSyncedAt: null
    };

    if (this.pool) {
      await this.pool.query(
        `INSERT INTO patrol_point_entries
          (id, session_id, patrol_date, officer_id, officer_name, point_no, scan_location, entry_method, qr_payload,
           opened_at, submitted_at, point_duration_sec, inspection_duration_sec, elapsed_from_start_sec,
           status, remarks, media_type, media_filename, media_local_url, media_drive_id, media_drive_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          entry.id, entry.sessionId, entry.patrolDate, entry.officerId, entry.officerName,
          entry.pointNo, entry.scanLocation, entry.entryMethod, entry.qrPayload || null,
          entry.openedAt, entry.submittedAt,
          entry.pointDurationSec, entry.inspectionDurationSec, entry.elapsedFromStartSec,
          entry.status, entry.remarks, entry.mediaType || null, entry.mediaFilename || null,
          entry.mediaLocalUrl || null, entry.mediaDriveId || null, entry.mediaDriveUrl || null
        ]
      );
      await this.pool.query(
        `UPDATE patrol_sessions
           SET points_completed = (SELECT COUNT(*)::int FROM patrol_point_entries WHERE session_id = $1),
               total_duration_sec = $2
         WHERE id = $1`,
        [entry.sessionId, entry.elapsedFromStartSec]
      );
    } else {
      this.localData.entries.push(entry);
      const sess = this.localData.sessions.find((s) => s.id === entry.sessionId);
      if (sess) {
        sess.pointsCompleted = this.localData.entries.filter((e) => e.sessionId === entry.sessionId).length;
        sess.totalDurationSec = entry.elapsedFromStartSec;
      }
      this._saveLocalStore();
    }
    return entry;
  }

  async updateEntryDriveMedia(entryId, { mediaDriveId, mediaDriveUrl }) {
    if (this.pool) {
      await this.pool.query(
        'UPDATE patrol_point_entries SET media_drive_id = $2, media_drive_url = $3 WHERE id = $1',
        [entryId, mediaDriveId, mediaDriveUrl]
      );
    } else {
      const found = this.localData.entries.find((e) => e.id === entryId);
      if (found) {
        found.mediaDriveId = mediaDriveId;
        found.mediaDriveUrl = mediaDriveUrl;
        this._saveLocalStore();
      }
    }
  }

  async completeSession({ sessionId, completedAt, totalDurationSec }) {
    if (this.pool) {
      const { rows } = await this.pool.query(
        `UPDATE patrol_sessions
           SET status = 'completed', completed_at = $2, total_duration_sec = $3,
               points_completed = (SELECT COUNT(*)::int FROM patrol_point_entries WHERE session_id = $1)
         WHERE id = $1
         RETURNING *`,
        [sessionId, completedAt, totalDurationSec]
      );
      return rows[0] ? this._mapSessionRow(rows[0]) : null;
    }
    const sess = this.localData.sessions.find((s) => s.id === sessionId);
    if (!sess) return null;
    sess.status = 'completed';
    sess.completedAt = completedAt;
    sess.totalDurationSec = totalDurationSec;
    sess.pointsCompleted = this.localData.entries.filter((e) => e.sessionId === sessionId).length;
    this._saveLocalStore();
    return sess;
  }

  async markAllSynced(syncedAtIso) {
    if (this.pool) {
      await this.pool.query('UPDATE patrol_sessions SET drive_synced_at = $1', [syncedAtIso]);
      await this.pool.query('UPDATE patrol_point_entries SET drive_synced_at = $1', [syncedAtIso]);
    } else {
      for (const s of this.localData.sessions) s.driveSyncedAt = syncedAtIso;
      for (const e of this.localData.entries) e.driveSyncedAt = syncedAtIso;
      this._saveLocalStore();
    }
  }

  async getFullSnapshot() {
    let sessions;
    let entries;
    if (this.pool) {
      const sRes = await this.pool.query('SELECT * FROM patrol_sessions ORDER BY patrol_date DESC, started_at DESC');
      const eRes = await this.pool.query('SELECT * FROM patrol_point_entries ORDER BY patrol_date DESC, submitted_at ASC');
      sessions = sRes.rows.map((r) => this._mapSessionRow(r));
      entries = eRes.rows.map((r) => this._mapEntryRow(r));
    } else {
      sessions = [...this.localData.sessions].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
      entries = [...this.localData.entries].sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
    }
    const officers = await this.getOfficers();
    const checkpoints = await this.getCheckpoints();
    return { officers, checkpoints, sessions, entries };
  }
}

module.exports = {
  PatrolDatabase,
  normalizePointNo
};
