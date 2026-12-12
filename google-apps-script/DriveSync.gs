/**
 * Sentinel Patrol — Google Drive Cloud Storage Backend (mugeshwaranmathi@gmail.com)
 *
 * Stores 100% of patrol data, sessions, point timings, remarks, and photos/videos
 * inside your specific Google Drive folder: "Patrol Web App Records".
 *
 * Setup (30 seconds):
 * 1. Open Patrol_Records_Database in Google Sheets (under mugeshwaranmathi@gmail.com)
 * 2. Click Extensions -> Apps Script
 * 3. Replace all code with this file and Save
 * 4. Click Deploy -> New deployment -> Web app
 *    - Execute as: Me (mugeshwaranmathi@gmail.com)
 *    - Who has access: Anyone
 * 5. Click Deploy, authorize Drive & Sheets, and copy the Web App URL (.../exec)
 */

const CONFIG = {
  FOLDER_ID: '1E41-iNsEZiLaxBzFFn8OFzNq-nYmqpY4',
  MEDIA_FOLDER_ID: '1Kp56N5GmvjwHPvXJalWMjjPt0MAhmkRR',
  SPREADSHEET_ID: '1pZ2xnthIkQ4c7C5giY6T8ti4PlDXGFZ9TyjNObbpAW8',
  JSON_FILE_ID: '1Tyjf_9UnGje2cMfpFzTEtmfMQs7zm0x4',
  TIMEZONE: 'Asia/Kolkata'
};

const DEFAULT_PASSWORDS = {
  'OFF-101': 'patrol123',
  'OFF-102': 'patrol123',
  'SUP-01': 'admin123'
};

function doGet() {
  return jsonOut_({
    ok: true,
    online: true,
    gpsEnabled: false,
    storage: 'Google Drive (Patrol Web App Records)',
    serverTimeIso: new Date().toISOString(),
    folderUrl: 'https://drive.google.com/drive/folders/' + CONFIG.FOLDER_ID,
    spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit'
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();

    if (action === 'health') {
      return jsonOut_({
        ok: true,
        online: true,
        gpsEnabled: false,
        serverTimeIso: new Date().toISOString(),
        serverDate: getIstDateKey_(new Date()),
        folderUrl: 'https://drive.google.com/drive/folders/' + CONFIG.FOLDER_ID,
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit'
      });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      const db = readDriveDb_();

      if (action === 'login') {
        return jsonOut_(handleLogin_(db, body));
      }

      const officer = requireAuth_(db, body.token);

      if (action === 'state') {
        return jsonOut_(buildState_(db, officer));
      }

      if (action === 'start') {
        ensureActiveSession_(db, officer, new Date());
        saveDriveDbAndSheet_(db);
        return jsonOut_(buildState_(db, officer));
      }

      if (action === 'open_point') {
        return jsonOut_(handleOpenPoint_(db, officer, body));
      }

      if (action === 'submit_point') {
        return jsonOut_(handleSubmitPoint_(db, officer, body));
      }

      if (action === 'complete') {
        return jsonOut_(handleComplete_(db, officer));
      }

      if (action === 'records') {
        return jsonOut_({
          ok: true,
          sessions: db.sessions,
          entries: db.entries,
          checkpoints: db.checkpoints,
          serverTimeIso: new Date().toISOString(),
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit'
        });
      }

      return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/* ==================== HANDLERS ==================== */

function handleLogin_(db, body) {
  const userId = String(body.userId || '').trim().toUpperCase();
  const password = String(body.password || '');
  const officer = db.officers.find(function(o) {
    return String(o.userId).toUpperCase() === userId && o.active !== false;
  });
  if (!officer) throw new Error('Invalid USER ID or PASSWORD');

  const pwMap = getPasswordMap_();
  const expected = pwMap[officer.userId.toUpperCase()];
  if (!expected || expected !== password) {
    throw new Error('Invalid USER ID or PASSWORD');
  }

  const token = signToken_({
    purpose: 'auth',
    userId: officer.userId,
    officerName: officer.officerName,
    role: officer.role || 'officer'
  }, 16 * 3600);

  return {
    ok: true,
    token: token,
    officer: {
      userId: officer.userId,
      officerName: officer.officerName,
      role: officer.role || 'officer'
    },
    serverTimeIso: new Date().toISOString()
  };
}

function buildState_(db, officer) {
  const active = db.sessions
    .filter(function(s) { return s.officerId === officer.userId && s.status === 'in_progress'; })
    .sort(function(a, b) { return new Date(b.startedAt) - new Date(a.startedAt); })[0] || null;

  const entries = active
    ? db.entries
        .filter(function(e) { return e.sessionId === active.id; })
        .sort(function(a, b) { return new Date(a.submittedAt) - new Date(b.submittedAt); })
    : [];

  const lastRef = entries.length > 0
    ? entries[entries.length - 1].submittedAt
    : (active ? active.startedAt : null);

  return {
    ok: true,
    officer: officer,
    serverTimeIso: new Date().toISOString(),
    session: active,
    entries: entries,
    checkpoints: db.checkpoints.filter(function(c) { return c.active !== false; }),
    lastPointReferenceIso: lastRef
  };
}

function ensureActiveSession_(db, officer, now) {
  let active = db.sessions
    .filter(function(s) { return s.officerId === officer.userId && s.status === 'in_progress'; })
    .sort(function(a, b) { return new Date(b.startedAt) - new Date(a.startedAt); })[0] || null;

  if (!active) {
    const dateKey = getIstDateKey_(now);
    active = {
      id: 'PTR-' + dateKey.replace(/-/g, '') + '-' + randHex_(6),
      patrolDate: dateKey,
      officerId: officer.userId,
      officerName: officer.officerName,
      startedAt: now.toISOString(),
      completedAt: null,
      totalDurationSec: 0,
      pointsCompleted: 0,
      status: 'in_progress',
      driveSyncedAt: now.toISOString()
    };
    db.sessions.unshift(active);
  }
  return active;
}

function handleOpenPoint_(db, officer, body) {
  const method = body.entryMethod === 'qr' ? 'qr' : 'manual';
  const rawInput = String(body.rawInput || '').trim();
  if (!rawInput) throw new Error('Point number or QR is required');

  const now = new Date();
  const existedBefore = db.sessions.some(function(s) {
    return s.officerId === officer.userId && s.status === 'in_progress';
  });
  const session = ensureActiveSession_(db, officer, now);
  if (!existedBefore) saveDriveDbAndSheet_(db);

  const normalized = normalizePointNo_(rawInput);
  const cp = db.checkpoints.find(function(c) {
    return c.active !== false && (
      String(c.qrCode).toUpperCase() === rawInput.toUpperCase() ||
      c.pointNo === normalized
    );
  });

  const pointNo = cp ? cp.pointNo : normalized;
  const scanLocation = cp ? cp.locationName : '';

  const entries = db.entries
    .filter(function(e) { return e.sessionId === session.id; })
    .sort(function(a, b) { return new Date(a.submittedAt) - new Date(b.submittedAt); });

  const lastRef = entries.length > 0 ? entries[entries.length - 1].submittedAt : session.startedAt;
  const openedAt = now.toISOString();

  const openToken = signToken_({
    purpose: 'point_open',
    sessionId: session.id,
    officerId: officer.userId,
    pointNo: pointNo,
    registeredLocation: scanLocation,
    entryMethod: method,
    qrPayload: method === 'qr' ? rawInput : null,
    openedAt: openedAt
  }, 4 * 3600);

  return {
    ok: true,
    openToken: openToken,
    session: session,
    pointNo: pointNo,
    scanLocation: scanLocation,
    entryMethod: method,
    openedAt: openedAt,
    officer: officer,
    lastPointReferenceIso: lastRef
  };
}

function handleSubmitPoint_(db, officer, body) {
  const claims = verifyToken_(body.openToken);
  if (!claims || claims.purpose !== 'point_open' || claims.officerId !== officer.userId) {
    throw new Error('Checkpoint entry expired. Please re-open the point.');
  }

  const session = db.sessions.find(function(s) {
    return s.id === claims.sessionId && s.status === 'in_progress';
  });
  if (!session) throw new Error('Patrol round is no longer active.');

  const scanLocation = claims.registeredLocation || String(body.customLocation || '').trim();
  if (!scanLocation) throw new Error('Location is required.');

  const submittedNow = new Date();
  const submittedAt = submittedNow.toISOString();

  const existing = db.entries
    .filter(function(e) { return e.sessionId === session.id; })
    .sort(function(a, b) { return new Date(a.submittedAt) - new Date(b.submittedAt); });

  const prevMs = existing.length > 0
    ? new Date(existing[existing.length - 1].submittedAt).getTime()
    : new Date(session.startedAt).getTime();

  const pointDurationSec = Math.max(1, Math.round((submittedNow.getTime() - prevMs) / 1000));
  const inspectionDurationSec = Math.max(1, Math.round((submittedNow.getTime() - new Date(claims.openedAt).getTime()) / 1000));
  const elapsedFromStartSec = Math.max(1, Math.round((submittedNow.getTime() - new Date(session.startedAt).getTime()) / 1000));

  let mediaType = null;
  let mediaDriveId = null;
  let mediaDriveUrl = null;
  let mediaLocalUrl = null;

  if (body.mediaBase64 && body.mediaMimeType) {
    mediaType = String(body.mediaMimeType).indexOf('video/') === 0 ? 'video' : 'photo';
    const folder = DriveApp.getFolderById(CONFIG.MEDIA_FOLDER_ID);
    const bytes = Utilities.base64Decode(body.mediaBase64);
    const safeName = session.patrolDate + '_PT' + claims.pointNo + '_' + officer.userId + '_' +
      Utilities.formatDate(submittedNow, CONFIG.TIMEZONE, 'HHmmss') + getExt_(body.mediaFilename, body.mediaMimeType);
    const blob = Utilities.newBlob(bytes, body.mediaMimeType, safeName);
    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (_) {}
    mediaDriveId = file.getId();
    mediaDriveUrl = 'https://drive.google.com/file/d/' + mediaDriveId + '/view';
    mediaLocalUrl = mediaType === 'photo'
      ? 'https://drive.google.com/thumbnail?id=' + mediaDriveId + '&sz=w400'
      : mediaDriveUrl;
  }

  const entry = {
    id: 'ENT-' + session.patrolDate.replace(/-/g, '') + '-' + randHex_(6),
    sessionId: session.id,
    patrolDate: session.patrolDate,
    officerId: officer.userId,
    officerName: officer.officerName,
    pointNo: claims.pointNo,
    scanLocation: scanLocation,
    entryMethod: claims.entryMethod,
    qrPayload: claims.qrPayload || null,
    openedAt: claims.openedAt,
    submittedAt: submittedAt,
    pointDurationSec: pointDurationSec,
    inspectionDurationSec: inspectionDurationSec,
    elapsedFromStartSec: elapsedFromStartSec,
    status: 'completed',
    remarks: String(body.remarks || '').trim(),
    mediaType: mediaType,
    mediaFilename: body.mediaFilename || null,
    mediaLocalUrl: mediaLocalUrl,
    mediaDriveId: mediaDriveId,
    mediaDriveUrl: mediaDriveUrl,
    driveSyncedAt: submittedAt
  };

  db.entries.push(entry);
  session.pointsCompleted = db.entries.filter(function(e) { return e.sessionId === session.id; }).length;
  session.totalDurationSec = elapsedFromStartSec;
  session.driveSyncedAt = submittedAt;

  saveDriveDbAndSheet_(db);

  return {
    ok: true,
    entry: entry,
    state: buildState_(db, officer)
  };
}

function handleComplete_(db, officer) {
  const session = db.sessions
    .filter(function(s) { return s.officerId === officer.userId && s.status === 'in_progress'; })
    .sort(function(a, b) { return new Date(b.startedAt) - new Date(a.startedAt); })[0];

  if (!session) throw new Error('No active patrol round to end.');

  const now = new Date();
  session.status = 'completed';
  session.completedAt = now.toISOString();
  session.totalDurationSec = Math.max(1, Math.round((now.getTime() - new Date(session.startedAt).getTime()) / 1000));
  session.pointsCompleted = db.entries.filter(function(e) { return e.sessionId === session.id; }).length;
  session.driveSyncedAt = session.completedAt;

  saveDriveDbAndSheet_(db);

  return {
    ok: true,
    session: session
  };
}

/* ==================== GOOGLE DRIVE STORAGE ==================== */

function readDriveDb_() {
  const file = DriveApp.getFileById(CONFIG.JSON_FILE_ID);
  const text = file.getBlob().getDataAsString('UTF-8');
  let data = null;
  try { data = JSON.parse(text); } catch (_) {}

  if (!data || !Array.isArray(data.sessions)) {
    data = {
      app: 'Sentinel Patrol Web App',
      version: '1.0.0',
      gpsEnabled: false,
      onlineOnly: true,
      lastSyncedAt: new Date().toISOString(),
      officers: [
        { userId: 'OFF-101', officerName: 'Officer Mugeshwaran', role: 'officer', active: true },
        { userId: 'OFF-102', officerName: 'Officer Ravi Kumar', role: 'officer', active: true },
        { userId: 'SUP-01', officerName: 'Supervisor Admin', role: 'supervisor', active: true }
      ],
      checkpoints: [
        { pointNo: '01', qrCode: 'PT-01', locationName: 'Main Gate — Entrance Security', sortOrder: 1, active: true },
        { pointNo: '02', qrCode: 'PT-02', locationName: 'North Perimeter Fence', sortOrder: 2, active: true },
        { pointNo: '03', qrCode: 'PT-03', locationName: 'Generator & Utility Room', sortOrder: 3, active: true },
        { pointNo: '04', qrCode: 'PT-04', locationName: 'Warehouse Loading Bay', sortOrder: 4, active: true },
        { pointNo: '05', qrCode: 'PT-05', locationName: 'South Parking Deck', sortOrder: 5, active: true },
        { pointNo: '06', qrCode: 'PT-06', locationName: 'Back Gate — Rear Exit', sortOrder: 6, active: true }
      ],
      sessions: [],
      entries: []
    };
  }
  return data;
}

function saveDriveDbAndSheet_(db) {
  const syncedAt = new Date().toISOString();
  db.lastSyncedAt = syncedAt;

  // 1. Update separate JSON database file in Google Drive
  DriveApp.getFileById(CONFIG.JSON_FILE_ID).setContent(JSON.stringify(db, null, 2));

  // 2. Sync readable tabs in Patrol_Records_Database Google Sheet
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);

  const sessionRows = [
    ['Session ID', 'Patrol Date', 'Officer ID', 'Officer Name', 'Start Time', 'Completed Time', 'Total Time Taken', 'Total Seconds', 'Points Completed', 'Status', 'Last Synced At']
  ].concat(db.sessions.map(function(s) {
    return [
      s.id, s.patrolDate, s.officerId, s.officerName,
      fmtReadable_(s.startedAt), s.completedAt ? fmtReadable_(s.completedAt) : 'In Progress',
      fmtDuration_(s.totalDurationSec), String(s.totalDurationSec || 0),
      String(s.pointsCompleted || 0), s.status === 'completed' ? 'Completed' : 'In Progress',
      fmtReadable_(syncedAt)
    ];
  }));

  const entryRows = [
    ['Entry ID', 'Session ID', 'Patrol Date', 'Locked Timestamp', 'Officer ID', 'Officer Name', 'Point No', 'Scan Location', 'Entry Method', 'Point Time Taken', 'Point Seconds', 'Inspection Seconds', 'Elapsed From Start', 'Status', 'Remarks', 'Media Type', 'Media Drive Link']
  ].concat(db.entries.map(function(e) {
    return [
      e.id, e.sessionId, e.patrolDate, fmtReadable_(e.submittedAt), e.officerId, e.officerName,
      'Point ' + e.pointNo, e.scanLocation, e.entryMethod === 'qr' ? 'QR Scan' : 'Manual Entry',
      fmtDuration_(e.pointDurationSec), String(e.pointDurationSec || 0), String(e.inspectionDurationSec || 0),
      fmtDuration_(e.elapsedFromStartSec), 'Completed', e.remarks || '', e.mediaType || 'None',
      e.mediaDriveUrl || ''
    ];
  }));

  const cpRows = [['Point No', 'QR Code', 'Location Name', 'Status']].concat(db.checkpoints.map(function(c) {
    return ['Point ' + c.pointNo, c.qrCode, c.locationName, c.active !== false ? 'Active' : 'Inactive'];
  }));

  const offRows = [['User ID', 'Officer Name', 'Role', 'Status']].concat(db.officers.map(function(o) {
    return [o.userId, o.officerName, o.role || 'officer', o.active !== false ? 'Active' : 'Inactive'];
  }));

  writeTab_(ss, 'Patrol_Sessions', sessionRows);
  writeTab_(ss, 'Point_Entries', entryRows);
  writeTab_(ss, 'Checkpoints', cpRows);
  writeTab_(ss, 'Officers', offRows);
}

function writeTab_(ss, name, rows) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  sheet.clearContents();
  if (rows.length > 0) {
    sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  }
}

/* ==================== AUTH & HELPERS ==================== */

function getSecret_() {
  const props = PropertiesService.getScriptProperties();
  let sec = props.getProperty('PATROL_HMAC_SECRET');
  if (!sec) {
    sec = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('PATROL_HMAC_SECRET', sec);
  }
  return sec;
}

function getPasswordMap_() {
  const props = PropertiesService.getScriptProperties();
  const custom = props.getProperty('PATROL_PASSWORDS_JSON');
  if (!custom) return DEFAULT_PASSWORDS;
  try { return Object.assign({}, DEFAULT_PASSWORDS, JSON.parse(custom)); } catch (_) { return DEFAULT_PASSWORDS; }
}

function signToken_(payload, ttlSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Object.assign({}, payload, { iat: nowSec, exp: nowSec + ttlSec });
  const encoded = Utilities.base64EncodeWebSafe(JSON.stringify(body));
  const sigBytes = Utilities.computeHmacSha256Signature(encoded, getSecret_());
  const sig = Utilities.base64EncodeWebSafe(sigBytes);
  return encoded + '.' + sig;
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], getSecret_()));
  if (parts[1] !== expected) return null;
  try {
    const parsed = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
    if (parsed.exp && Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function requireAuth_(db, token) {
  const claims = verifyToken_(token);
  if (!claims || claims.purpose !== 'auth' || !claims.userId) {
    throw new Error('Unauthorized');
  }
  const officer = db.officers.find(function(o) {
    return o.userId === claims.userId && o.active !== false;
  });
  if (!officer) throw new Error('Unauthorized');
  return { userId: officer.userId, officerName: officer.officerName, role: officer.role || 'officer' };
}

function normalizePointNo_(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return String(raw || '').trim().toUpperCase();
  const n = parseInt(digits, 10);
  return n < 10 ? '0' + n : String(n);
}

function getIstDateKey_(date) {
  return Utilities.formatDate(date, CONFIG.TIMEZONE, 'yyyy-MM-dd');
}

function fmtReadable_(iso) {
  if (!iso) return '';
  return Utilities.formatDate(new Date(iso), CONFIG.TIMEZONE, 'dd MMM yyyy, hh:mm:ss a');
}

function fmtDuration_(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return h + 'h ' + ('0' + m).slice(-2) + 'm ' + ('0' + s).slice(-2) + 's';
  if (m > 0) return m + 'm ' + ('0' + s).slice(-2) + 's';
  return s + 's';
}

function randHex_(len) {
  return Utilities.getUuid().replace(/-/g, '').slice(0, len).toUpperCase();
}

function getExt_(filename, mime) {
  if (filename && filename.indexOf('.') >= 0) {
    const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase().replace(/[^a-z0-9.]/g, '');
    if (ext.length <= 6) return ext;
  }
  if (mime === 'image/png') return '.png';
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'video/mp4') return '.mp4';
  if (mime === 'video/webm') return '.webm';
  return '.bin';
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
