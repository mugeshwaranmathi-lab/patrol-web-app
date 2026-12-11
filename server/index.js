require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const QRCode = require('qrcode');

const { PatrolDatabase, normalizePointNo } = require('./db');
const { hashPassword, verifyPassword, signPayload, verifyToken, createAuthMiddleware } = require('./auth');
const { DriveSyncService } = require('./driveSync');

const PORT = Number(process.env.PORT || 3080);
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const rand = crypto.randomBytes(4).toString('hex');
    cb(null, `patrol_${stamp}_${rand}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/'))) {
      return cb(null, true);
    }
    return cb(new Error('Only photo (image) or video files are allowed.'));
  }
});

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function startServer() {
  const db = new PatrolDatabase();
  await db.init();

  const driveSync = new DriveSyncService();
  // Initial sync of checkpoints & officers to Google Drive
  driveSync.scheduleSync(db);

  const app = express();
  const requireAuth = createAuthMiddleware(db);

  app.use(express.json({ limit: '4mb' }));

  // Strictly prevent offline caching of API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use(express.static(path.join(__dirname, '..', 'public'), {
    etag: false,
    maxAge: 0
  }));

  // ---- Health & Authoritative Online Server Time ----
  app.get('/api/health', (_req, res) => {
    const now = new Date();
    res.json({
      online: true,
      onlineOnly: true,
      gpsEnabled: false,
      serverTimeIso: now.toISOString(),
      serverDate: getLocalDateKey(now),
      database: db.getStatus(),
      drive: driveSync.getInfo()
    });
  });

  // ---- Authentication ----
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { userId, password } = req.body || {};
      if (!userId || !password) {
        return res.status(400).json({ error: 'Please enter both USER ID and PASSWORD.' });
      }
      const officer = await db.getOfficerById(userId);
      if (!officer || !officer.active || !verifyPassword(password, officer.passwordHash)) {
        return res.status(401).json({ error: 'Invalid USER ID or PASSWORD.' });
      }
      const token = signPayload({
        userId: officer.userId,
        officerName: officer.officerName,
        role: officer.role
      });
      res.json({
        token,
        officer: {
          userId: officer.userId,
          officerName: officer.officerName,
          role: officer.role
        },
        serverTimeIso: new Date().toISOString()
      });
    } catch (err) {
      console.error('[Login error]', err);
      res.status(500).json({ error: 'Login failed on server.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
      const activeSession = await db.getActiveSessionForOfficer(req.officer.userId);
      const activeEntries = activeSession ? await db.getEntriesForSession(activeSession.id) : [];
      const checkpoints = await db.getCheckpoints();
      const snapshot = await db.getFullSnapshot();
      const uniqueDates = new Set(snapshot.sessions.map((s) => s.patrolDate)).size;

      res.json({
        officer: req.officer,
        serverTimeIso: new Date().toISOString(),
        activeSession,
        activeEntries,
        stats: {
          totalCheckpoints: checkpoints.length,
          totalSessions: snapshot.sessions.length,
          totalEntries: snapshot.entries.length,
          totalDates: uniqueDates
        },
        database: db.getStatus(),
        drive: driveSync.getInfo()
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (_req, res) => {
    res.json({ ok: true });
  });

  // ---- Checkpoints & Printable QR Codes ----
  app.get('/api/checkpoints', requireAuth, async (_req, res) => {
    const checkpoints = await db.getCheckpoints();
    res.json({ checkpoints });
  });

  app.post('/api/checkpoints', requireAuth, async (req, res) => {
    try {
      const { pointNo, locationName } = req.body || {};
      const cleanPoint = normalizePointNo(pointNo);
      if (!cleanPoint || !locationName || !String(locationName).trim()) {
        return res.status(400).json({ error: 'Point number and location name are required.' });
      }
      const checkpoint = await db.upsertCheckpoint({ pointNo: cleanPoint, locationName });
      driveSync.scheduleSync(db);
      res.status(201).json({ checkpoint });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Could not save checkpoint.' });
    }
  });

  app.get('/api/checkpoints/qr-codes', requireAuth, async (_req, res) => {
    try {
      const checkpoints = await db.getCheckpoints();
      const items = await Promise.all(
        checkpoints.map(async (cp) => {
          const qrText = cp.qrCode;
          const qrDataUrl = await QRCode.toDataURL(qrText, {
            width: 320,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' }
          });
          return { ...cp, qrText, qrDataUrl };
        })
      );
      res.json({ items });
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate QR codes.' });
    }
  });

  // ---- Officers Management (Supervisor) ----
  app.get('/api/officers', requireAuth, async (_req, res) => {
    const officers = await db.getOfficers();
    res.json({ officers });
  });

  app.post('/api/officers', requireAuth, async (req, res) => {
    try {
      if (req.officer.role !== 'supervisor') {
        return res.status(403).json({ error: 'Supervisor access required to add officers.' });
      }
      const { userId, officerName, password, role } = req.body || {};
      if (!userId || !officerName || !password || String(password).length < 4) {
        return res.status(400).json({ error: 'User ID, officer name, and password (min 4 chars) are required.' });
      }
      const officer = await db.createOfficer({
        userId,
        officerName,
        passwordHash: hashPassword(password),
        role: role === 'supervisor' ? 'supervisor' : 'officer'
      });
      driveSync.scheduleSync(db);
      res.status(201).json({ officer });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Could not add officer.' });
    }
  });

  // ---- Active Patrol Round ----
  app.get('/api/patrol/active', requireAuth, async (req, res) => {
    const session = await db.getActiveSessionForOfficer(req.officer.userId);
    const entries = session ? await db.getEntriesForSession(session.id) : [];
    const checkpoints = await db.getCheckpoints();
    const now = new Date();
    const lastTimestampIso = entries.length > 0
      ? entries[entries.length - 1].submittedAt
      : (session ? session.startedAt : null);

    res.json({
      serverTimeIso: now.toISOString(),
      session,
      entries,
      checkpoints,
      lastPointReferenceIso: lastTimestampIso
    });
  });

  app.post('/api/patrol/start', requireAuth, async (req, res) => {
    try {
      let session = await db.getActiveSessionForOfficer(req.officer.userId);
      if (!session) {
        const now = new Date();
        session = await db.startSession({
          officerId: req.officer.userId,
          officerName: req.officer.officerName,
          startedAt: now.toISOString(),
          patrolDate: getLocalDateKey(now)
        });
        driveSync.scheduleSync(db);
      }
      const entries = await db.getEntriesForSession(session.id);
      res.status(201).json({
        session,
        entries,
        serverTimeIso: new Date().toISOString()
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to start patrol session.' });
    }
  });

  // ---- Open Point Entry Screen (Locks Server Date/Time + Auto Officer Name + Location) ----
  app.post('/api/patrol/point/open', requireAuth, async (req, res) => {
    try {
      const { entryMethod, rawInput, customLocation } = req.body || {};
      const method = entryMethod === 'qr' ? 'qr' : 'manual';
      const cleanedRaw = String(rawInput || '').trim();
      if (!cleanedRaw) {
        return res.status(400).json({ error: method === 'qr' ? 'QR code data is empty.' : 'Please enter a checkpoint number.' });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const patrolDate = getLocalDateKey(now);

      // Ensure an active patrol session exists (auto-starts clock if officer goes straight to Scan/Manual)
      let session = await db.getActiveSessionForOfficer(req.officer.userId);
      if (!session) {
        session = await db.startSession({
          officerId: req.officer.userId,
          officerName: req.officer.officerName,
          startedAt: nowIso,
          patrolDate
        });
      }

      const matched = await db.findCheckpoint(cleanedRaw);
      let pointNo;
      let scanLocation;
      let isRegisteredPoint = false;

      if (matched) {
        pointNo = matched.pointNo;
        scanLocation = matched.locationName;
        isRegisteredPoint = !matched.customFromQr;
      } else {
        pointNo = normalizePointNo(cleanedRaw);
        scanLocation = String(customLocation || '').trim();
      }

      const existingEntries = await db.getEntriesForSession(session.id);
      const alreadyLogged = existingEntries.some((e) => e.pointNo === pointNo);
      const lastRefIso = existingEntries.length > 0
        ? existingEntries[existingEntries.length - 1].submittedAt
        : session.startedAt;

      // Sign immutable opened timestamp token so Date & Time cannot be modified on the client
      const openToken = signPayload(
        {
          purpose: 'point_open',
          sessionId: session.id,
          officerId: req.officer.userId,
          officerName: req.officer.officerName,
          pointNo,
          registeredLocation: scanLocation || '',
          entryMethod: method,
          qrPayload: method === 'qr' ? cleanedRaw : null,
          openedAt: nowIso,
          patrolDate
        },
        60 * 60 * 4
      );

      res.json({
        openToken,
        session,
        pointNo,
        scanLocation,
        isRegisteredPoint,
        alreadyLogged,
        entryMethod: method,
        openedAt: nowIso,
        patrolDate,
        officer: req.officer,
        lastPointReferenceIso: lastRefIso
      });
    } catch (err) {
      console.error('[Point open error]', err);
      res.status(500).json({ error: 'Could not open checkpoint entry screen.' });
    }
  });

  // ---- Submit Point Entry (Photo/Video + Remarks + Immutable Server Timing + Drive Sync) ----
  app.post('/api/patrol/point/submit', requireAuth, (req, res, next) => {
    upload.single('media')(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message || 'Media upload failed.' });
      next();
    });
  }, async (req, res) => {
    try {
      const { openToken, remarks = '', customLocation = '' } = req.body || {};
      const claims = verifyToken(openToken);
      if (!claims || claims.purpose !== 'point_open' || claims.officerId !== req.officer.userId) {
        return res.status(400).json({ error: 'Invalid or expired checkpoint session token. Please re-scan or re-enter point.' });
      }

      const session = await db.getSessionById(claims.sessionId);
      if (!session || session.status !== 'in_progress') {
        return res.status(400).json({ error: 'Patrol session is no longer active.' });
      }

      const scanLocation = claims.registeredLocation || String(customLocation || '').trim();
      if (!scanLocation) {
        return res.status(400).json({ error: 'Scan location name is required.' });
      }

      // Authoritative server-side timing (NO GPS!)
      const submittedNow = new Date();
      const submittedAtIso = submittedNow.toISOString();
      const existingEntries = await db.getEntriesForSession(session.id);

      const previousRefMs = existingEntries.length > 0
        ? new Date(existingEntries[existingEntries.length - 1].submittedAt).getTime()
        : new Date(session.startedAt).getTime();

      const openedMs = new Date(claims.openedAt).getTime();
      const startedMs = new Date(session.startedAt).getTime();
      const submittedMs = submittedNow.getTime();

      const pointDurationSec = Math.max(1, Math.round((submittedMs - previousRefMs) / 1000));
      const inspectionDurationSec = Math.max(1, Math.round((submittedMs - openedMs) / 1000));
      const elapsedFromStartSec = Math.max(1, Math.round((submittedMs - startedMs) / 1000));

      let mediaType = null;
      let mediaFilename = null;
      let mediaLocalUrl = null;
      let mediaDriveId = null;
      let mediaDriveUrl = null;

      if (req.file) {
        mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'photo';
        mediaFilename = req.file.filename;
        mediaLocalUrl = `/uploads/${req.file.filename}`;
        try {
          const uploaded = await driveSync.uploadMedia(req.file.path, req.file.filename, req.file.mimetype);
          mediaDriveId = uploaded.mediaDriveId;
          mediaDriveUrl = uploaded.mediaDriveUrl;
        } catch (driveErr) {
          console.warn('[DriveSync] Media upload deferred/failed:', driveErr.message);
        }
      }

      const entry = await db.createPointEntry({
        sessionId: session.id,
        patrolDate: session.patrolDate,
        officerId: req.officer.userId,
        officerName: req.officer.officerName,
        pointNo: claims.pointNo,
        scanLocation,
        entryMethod: claims.entryMethod,
        qrPayload: claims.qrPayload,
        openedAt: claims.openedAt,
        submittedAt: submittedAtIso,
        pointDurationSec,
        inspectionDurationSec,
        elapsedFromStartSec,
        remarks: String(remarks || '').trim(),
        mediaType,
        mediaFilename,
        mediaLocalUrl,
        mediaDriveId,
        mediaDriveUrl
      });

      const updatedSession = await db.getSessionById(session.id);
      const updatedEntries = await db.getEntriesForSession(session.id);

      // Sync to Google Drive immediately so user's separate file stays live
      let driveStatus = driveSync.getInfo();
      try {
        driveStatus = await driveSync.syncNow(db);
      } catch (syncErr) {
        console.warn('[DriveSync] Sync warning after point submit:', syncErr.message);
        driveStatus = driveSync.getInfo();
      }

      res.status(201).json({
        entry,
        session: updatedSession,
        entries: updatedEntries,
        drive: driveStatus
      });
    } catch (err) {
      console.error('[Point submit error]', err);
      res.status(500).json({ error: 'Failed to save checkpoint entry.' });
    }
  });

  // ---- Complete Patrol Round ----
  app.post('/api/patrol/complete', requireAuth, async (req, res) => {
    try {
      const session = await db.getActiveSessionForOfficer(req.officer.userId);
      if (!session) {
        return res.status(400).json({ error: 'No active patrol session to complete.' });
      }
      const entries = await db.getEntriesForSession(session.id);
      const completedAt = new Date().toISOString();
      const totalDurationSec = Math.max(
        1,
        Math.round((new Date(completedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
      );

      const completedSession = await db.completeSession({
        sessionId: session.id,
        completedAt,
        totalDurationSec
      });

      let driveStatus = driveSync.getInfo();
      try {
        driveStatus = await driveSync.syncNow(db);
      } catch (syncErr) {
        console.warn('[DriveSync] Sync warning on complete:', syncErr.message);
        driveStatus = driveSync.getInfo();
      }

      res.json({
        session: completedSession,
        entries,
        drive: driveStatus
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to complete patrol session.' });
    }
  });

  // ---- Records Grouped by Date ----
  app.get('/api/records', requireAuth, async (_req, res) => {
    try {
      const snapshot = await db.getFullSnapshot();
      const entriesBySession = new Map();
      for (const e of snapshot.entries) {
        if (!entriesBySession.has(e.sessionId)) entriesBySession.set(e.sessionId, []);
        entriesBySession.get(e.sessionId).push(e);
      }

      const byDate = new Map();
      for (const s of snapshot.sessions) {
        const sessionEntries = (entriesBySession.get(s.id) || []).sort(
          (a, b) => new Date(a.submittedAt) - new Date(b.submittedAt)
        );
        const enrichedSession = { ...s, entries: sessionEntries };
        if (!byDate.has(s.patrolDate)) {
          byDate.set(s.patrolDate, {
            patrolDate: s.patrolDate,
            totalSessions: 0,
            totalPointsCompleted: 0,
            totalDurationSec: 0,
            sessions: []
          });
        }
        const group = byDate.get(s.patrolDate);
        group.sessions.push(enrichedSession);
        group.totalSessions += 1;
        group.totalPointsCompleted += sessionEntries.length;
        group.totalDurationSec += Number(s.totalDurationSec || 0);
      }

      const dateGroups = Array.from(byDate.values()).sort((a, b) =>
        b.patrolDate.localeCompare(a.patrolDate)
      );

      res.json({
        dateGroups,
        checkpoints: snapshot.checkpoints,
        drive: driveSync.getInfo(),
        database: db.getStatus()
      });
    } catch (err) {
      console.error('[Records error]', err);
      res.status(500).json({ error: 'Failed to load patrol records.' });
    }
  });

  // ---- Manual Drive Sync Trigger ----
  app.post('/api/drive/sync', requireAuth, async (_req, res) => {
    try {
      const driveStatus = await driveSync.syncNow(db);
      res.json({ ok: true, drive: driveStatus });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || 'Drive sync failed.', drive: driveSync.getInfo() });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Sentinel Patrol] Online-only Web App running at http://localhost:${PORT}`);
    console.log(`[Sentinel Patrol] Google Drive Sheet: ${driveSync.getInfo().spreadsheetUrl}`);
  });
}

startServer().catch((err) => {
  console.error('[Fatal] Server startup failed:', err);
  process.exit(1);
});
