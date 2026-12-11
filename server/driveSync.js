const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const CONFIG_PATH = path.join(__dirname, '..', 'config', 'drive-config.json');

function formatDurationHuman(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function formatReadableTimestamp(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

class DriveSyncService {
  constructor() {
    this.config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    this.status = 'ready';
    this.lastSyncedAt = null;
    this.lastError = null;
    this.queue = Promise.resolve();
    this.cliEnv = {
      ...process.env,
      PATH: `/opt/antigravity/bin:${process.env.PATH || ''}`
    };
  }

  getInfo() {
    return {
      status: this.status,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      folderName: this.config.folderName,
      folderUrl: this.config.folderUrl,
      spreadsheetName: this.config.spreadsheetName,
      spreadsheetUrl: this.config.spreadsheetUrl,
      jsonFileName: this.config.jsonFileName,
      jsonFileUrl: this.config.jsonFileUrl,
      mediaFolderUrl: this.config.mediaFolderUrl
    };
  }

  async uploadMedia(localFilePath, filename, mimeType) {
    const webhookUrl = (process.env.DRIVE_WEBHOOK_URL || '').trim();
    if (webhookUrl) {
      const base64 = fs.readFileSync(localFilePath).toString('base64');
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_media',
          filename,
          mimeType,
          base64
        })
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Webhook media upload failed');
      return { mediaDriveId: json.fileId, mediaDriveUrl: json.url };
    }

    const args = ['mutate', 'upload', localFilePath, '--parent', this.config.mediaFolderId];
    if (mimeType) args.push('--mime-type', mimeType);
    const { stdout } = await execFileAsync('gdrive', args, {
      env: this.cliEnv,
      timeout: 60000
    });
    const match = stdout.match(/ID:\s*([A-Za-z0-9_-]+)/);
    const fileId = match ? match[1] : null;
    return {
      mediaDriveId: fileId,
      mediaDriveUrl: fileId ? `https://drive.google.com/file/d/${fileId}/view` : this.config.mediaFolderUrl
    };
  }

  scheduleSync(db) {
    this.queue = this.queue
      .then(() => this._performFullSync(db))
      .catch((err) => {
        this.status = 'error';
        this.lastError = err.message || String(err);
        console.error('[DriveSync] Background sync error:', this.lastError);
      });
    return this.queue;
  }

  async syncNow(db) {
    const run = this.queue.then(() => this._performFullSync(db));
    this.queue = run.catch(() => {});
    return run;
  }

  async _performFullSync(db) {
    this.status = 'syncing';
    this.lastError = null;
    const syncedAt = new Date().toISOString();

    try {
      const snapshot = await db.getFullSnapshot();
      const sessionRows = [
        ['Session ID', 'Patrol Date', 'Officer ID', 'Officer Name', 'Start Time', 'Completed Time', 'Total Time Taken', 'Total Seconds', 'Points Completed', 'Status', 'Last Synced At'],
        ...snapshot.sessions.map((s) => [
          s.id,
          s.patrolDate,
          s.officerId,
          s.officerName,
          formatReadableTimestamp(s.startedAt),
          s.completedAt ? formatReadableTimestamp(s.completedAt) : 'In Progress',
          formatDurationHuman(s.totalDurationSec),
          String(s.totalDurationSec || 0),
          String(s.pointsCompleted || 0),
          s.status === 'completed' ? 'Completed' : 'In Progress',
          formatReadableTimestamp(syncedAt)
        ])
      ];

      const entryRows = [
        ['Entry ID', 'Session ID', 'Patrol Date', 'Locked Timestamp', 'Officer ID', 'Officer Name', 'Point No', 'Scan Location', 'Entry Method', 'Point Time Taken', 'Point Seconds', 'Inspection Seconds', 'Elapsed From Start', 'Status', 'Remarks', 'Media Type', 'Media Drive Link'],
        ...snapshot.entries.map((e) => [
          e.id,
          e.sessionId,
          e.patrolDate,
          formatReadableTimestamp(e.submittedAt),
          e.officerId,
          e.officerName,
          `Point ${e.pointNo}`,
          e.scanLocation,
          e.entryMethod === 'qr' ? 'QR Scan' : 'Manual Entry',
          formatDurationHuman(e.pointDurationSec),
          String(e.pointDurationSec || 0),
          String(e.inspectionDurationSec || 0),
          formatDurationHuman(e.elapsedFromStartSec),
          'Completed',
          e.remarks || '',
          e.mediaType || 'None',
          e.mediaDriveUrl || ''
        ])
      ];

      const checkpointRows = [
        ['Point No', 'QR Code', 'Location Name', 'Status'],
        ...snapshot.checkpoints.map((c) => [`Point ${c.pointNo}`, c.qrCode, c.locationName, c.active !== false ? 'Active' : 'Inactive'])
      ];

      const officerRows = [
        ['User ID', 'Officer Name', 'Role', 'Status'],
        ...snapshot.officers.map((o) => [o.userId, o.officerName, o.role, o.active !== false ? 'Active' : 'Inactive'])
      ];

      const jsonSnapshot = {
        app: 'Sentinel Patrol Web App',
        version: '1.0.0',
        gpsEnabled: false,
        onlineOnly: true,
        lastSyncedAt: syncedAt,
        officers: snapshot.officers,
        checkpoints: snapshot.checkpoints,
        sessions: snapshot.sessions,
        entries: snapshot.entries
      };

      const webhookUrl = (process.env.DRIVE_WEBHOOK_URL || '').trim();
      if (webhookUrl) {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_all',
            sessionRows,
            entryRows,
            checkpointRows,
            officerRows,
            jsonSnapshot
          })
        });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || 'Drive webhook sync failed');
      } else {
        const token = crypto.randomBytes(5).toString('hex');
        const tmpBatch = path.join(os.tmpdir(), `patrol_sheet_batch_${token}.json`);
        const tmpJson = path.join(os.tmpdir(), `patrol_sync_${token}.json`);

        const batchOps = [
          { op: 'clear', range: 'Patrol_Sessions!A2:K10000' },
          { op: 'write', range: 'Patrol_Sessions!A1', data: sessionRows },
          { op: 'clear', range: 'Point_Entries!A2:Q10000' },
          { op: 'write', range: 'Point_Entries!A1', data: entryRows },
          { op: 'clear', range: 'Checkpoints!A2:D1000' },
          { op: 'write', range: 'Checkpoints!A1', data: checkpointRows },
          { op: 'clear', range: 'Officers!A2:D1000' },
          { op: 'write', range: 'Officers!A1', data: officerRows }
        ];

        fs.writeFileSync(tmpBatch, JSON.stringify(batchOps), 'utf8');
        fs.writeFileSync(tmpJson, JSON.stringify(jsonSnapshot, null, 2), 'utf8');

        try {
          await execFileAsync('gsheets', ['mutate', 'batch', this.config.spreadsheetId, '-f', tmpBatch], {
            env: this.cliEnv,
            timeout: 45000
          });
          await execFileAsync('gdrive', ['mutate', 'update', this.config.jsonFileId, tmpJson, '--mime-type', 'application/json'], {
            env: this.cliEnv,
            timeout: 45000
          });
        } finally {
          fs.rmSync(tmpBatch, { force: true });
          fs.rmSync(tmpJson, { force: true });
        }
      }

      await db.markAllSynced(syncedAt);
      this.status = 'synced';
      this.lastSyncedAt = syncedAt;
      this.lastError = null;
      return this.getInfo();
    } catch (err) {
      this.status = 'error';
      this.lastError = err.message || String(err);
      throw err;
    }
  }
}

module.exports = {
  DriveSyncService,
  formatDurationHuman
};
