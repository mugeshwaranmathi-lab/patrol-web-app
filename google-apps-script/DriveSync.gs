/**
 * Sentinel Patrol Web App — Optional Standalone Google Apps Script Sync Webhook
 *
 * When running inside Antigravity / local server with Google Drive CLI connected,
 * sync works automatically out of the box.
 *
 * If you later deploy this web app to external hosting (e.g. Render, Railway, Vercel),
 * open your Google Sheet "Patrol_Records_Database" -> Extensions -> Apps Script,
 * paste this file, click Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone),
 * and set DRIVE_WEBHOOK_URL to the deployed URL.
 */

const FOLDER_ID = '1E41-iNsEZiLaxBzFFn8OFzNq-nYmqpY4';
const MEDIA_FOLDER_ID = '1Kp56N5GmvjwHPvXJalWMjjPt0MAhmkRR';
const SPREADSHEET_ID = '1pZ2xnthIkQ4c7C5giY6T8ti4PlDXGFZ9TyjNObbpAW8';
const JSON_FILE_ID = '1Tyjf_9UnGje2cMfpFzTEtmfMQs7zm0x4';

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);

    if (payload.action === 'upload_media') {
      const folder = DriveApp.getFolderById(MEDIA_FOLDER_ID);
      const bytes = Utilities.base64Decode(payload.base64);
      const blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', payload.filename);
      const file = folder.createFile(blob);
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        fileId: file.getId(),
        url: file.getUrl()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'sync_all') {
      writeTab_(ss, 'Patrol_Sessions', payload.sessionRows);
      writeTab_(ss, 'Point_Entries', payload.entryRows);
      writeTab_(ss, 'Checkpoints', payload.checkpointRows);
      writeTab_(ss, 'Officers', payload.officerRows);

      if (payload.jsonSnapshot) {
        const jsonFile = DriveApp.getFileById(JSON_FILE_ID);
        jsonFile.setContent(JSON.stringify(payload.jsonSnapshot, null, 2));
      }

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        syncedAt: new Date().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function writeTab_(ss, tabName, rows) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) sheet = ss.insertSheet(tabName);
  sheet.clearContents();
  if (rows && rows.length > 0) {
    sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  }
}
