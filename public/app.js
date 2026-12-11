(() => {
  'use strict';

  const state = {
    token: sessionStorage.getItem('patrol_auth_token') || '',
    officer: null,
    screen: 'login',
    serverOffsetMs: 0,
    drive: null,
    checkpoints: [],
    activeSession: null,
    activeEntries: [],
    lastPointRefIso: null,
    openedEntry: null,
    mediaFile: null,
    mediaPreviewUrl: null,
    dateGroups: [],
    qrStream: null,
    qrRaf: null,
    camStream: null,
    recorder: null,
    chunks: []
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const durFmt = typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function'
    ? new Intl.DurationFormat('en-US', { style: 'narrow' }) : null;

  function fmtDur(totalSec) {
    const sec = Math.max(0, Math.round(Number(totalSec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (durFmt) {
      const p = {};
      if (h > 0) p.hours = h;
      if (m > 0 || h > 0) p.minutes = m;
      p.seconds = s;
      return durFmt.format(p);
    }
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function fmtWatch(totalSec, hours = true) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (hours || h > 0)
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
    }).format(new Date(iso));
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(iso));
  }

  function fmtDateLabel(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d));
  }

  function nowMs() { return Date.now() + state.serverOffsetMs; }

  let toastT;
  function toast(msg, kind = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `toast ${kind}`;
    el.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function setOnline(online) {
    const pill = $('#online-pill');
    pill.classList.toggle('is-online', online);
    pill.classList.toggle('is-offline', !online);
    $('#online-pill-text').textContent = online ? 'Online' : 'Offline';
    const dlg = $('#offline-dialog');
    if (!online && !dlg.open) dlg.showModal();
    if (online && dlg.open) dlg.close();
  }

  async function api(url, opts = {}) {
    if (!navigator.onLine) { setOnline(false); throw new Error('No internet connection.'); }
    const headers = { ...(opts.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    if (!(opts.body instanceof FormData) && opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    let res;
    try { res = await fetch(url, { ...opts, headers, cache: 'no-store' }); }
    catch { setOnline(false); throw new Error('Server unreachable.'); }
    setOnline(true);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/auth/login') {
      state.token = ''; state.officer = null; sessionStorage.removeItem('patrol_auth_token');
      nav('login');
      throw new Error('Please log in again.');
    }
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function checkHealth() {
    try {
      const d = await api('/api/health');
      if (d.serverTimeIso) state.serverOffsetMs = new Date(d.serverTimeIso).getTime() - Date.now();
      if (d.drive) {
        state.drive = d.drive;
        $('#home-drive-link').href = d.drive.spreadsheetUrl || '#';
        $('#records-sheet-link').href = d.drive.spreadsheetUrl || '#';
      }
      return true;
    } catch { return false; }
  }

  function nav(screen) {
    state.screen = screen;
    ['login', 'home', 'patrol', 'entry', 'records'].forEach((n) => { $(`#screen-${n}`).hidden = n !== screen; });
    $('#app-header').hidden = screen === 'login';
    $('#btn-back').hidden = screen === 'login' || screen === 'home';
    $('#btn-back-label').textContent = screen === 'entry' ? 'Patrol' : 'Home';
    $('#btn-back').setAttribute('aria-label', screen === 'entry' ? 'Back to Patrol' : 'Back to Home');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function normPoint(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    const n = parseInt(digits, 10);
    return n < 10 ? `0${n}` : String(n);
  }

  async function loadHome() {
    const d = await api('/api/auth/me');
    state.officer = d.officer;
    state.activeSession = d.activeSession;
    state.activeEntries = d.activeEntries || [];
    if (d.serverTimeIso) state.serverOffsetMs = new Date(d.serverTimeIso).getTime() - Date.now();
    if (d.drive) {
      state.drive = d.drive;
      $('#home-drive-link').href = d.drive.spreadsheetUrl || '#';
      $('#records-sheet-link').href = d.drive.spreadsheetUrl || '#';
    }
    $('#header-officer-meta').textContent = `${d.officer.officerName} (${d.officer.userId})`;
    nav('home');
  }

  async function loadPatrol() {
    const d = await api('/api/patrol/active');
    if (d.serverTimeIso) state.serverOffsetMs = new Date(d.serverTimeIso).getTime() - Date.now();
    state.activeSession = d.session;
    state.activeEntries = d.entries || [];
    state.checkpoints = d.checkpoints || [];
    state.lastPointRefIso = d.lastPointReferenceIso;
    renderPatrol();
    nav('patrol');
  }

  function renderPatrol() {
    const done = new Map(state.activeEntries.map((e) => [e.pointNo, e]));
    $('#patrol-points-progress').textContent = `${state.activeEntries.length} / ${state.checkpoints.length}`;

    // Single Start / End Toggle Button
    const toggleBtn = $('#btn-patrol-toggle');
    if (state.activeSession) {
      toggleBtn.textContent = 'END PATROL';
      toggleBtn.className = 'btn btn-danger';
    } else {
      toggleBtn.textContent = 'START PATROL';
      toggleBtn.className = 'btn btn-green';
      $('#patrol-total-timer').textContent = '00:00:00';
      $('#patrol-leg-timer').textContent = '00:00';
    }

    const rows = state.checkpoints.map((cp) => {
      const e = done.get(cp.pointNo);
      return `<button type="button" class="cp-row cp-row-btn ${e ? 'done' : ''}" data-point="${esc(cp.pointNo)}">
        <span class="cp-name">Point ${esc(cp.pointNo)} — ${esc(cp.locationName)}</span>
        ${e
          ? `<span class="pill pill-green">Checked • ${esc(fmtDur(e.pointDurationSec))}</span>`
          : `<span class="pill pill-gray">Pending</span>`}
      </button>`;
    });
    state.activeEntries.forEach((e) => {
      if (!state.checkpoints.some((c) => c.pointNo === e.pointNo)) {
        rows.push(`<div class="cp-row done"><span class="cp-name">Point ${esc(e.pointNo)} — ${esc(e.scanLocation)}</span><span class="pill pill-green">Checked • ${esc(fmtDur(e.pointDurationSec))}</span></div>`);
      }
    });
    $('#patrol-checklist').innerHTML = rows.join('');
    $$('#patrol-checklist .cp-row-btn').forEach((b) => b.addEventListener('click', () => openEntry('manual', b.dataset.point)));
    updateManualPreview();
  }

  function updateManualPreview() {
    const input = $('#manual-point-input');
    const digitsOnly = input.value.replace(/\D/g, '');
    if (input.value !== digitsOnly) input.value = digitsOnly;
    const prev = $('#manual-location-preview');
    if (!digitsOnly) { prev.hidden = true; return; }
    const n = normPoint(digitsOnly);
    const cp = state.checkpoints.find((c) => c.pointNo === n);
    prev.textContent = cp ? `Point ${cp.pointNo} — ${cp.locationName}` : `Point ${n}`;
    prev.hidden = false;
  }

  async function openEntry(method, rawInput) {
    try {
      const d = await api('/api/patrol/point/open', {
        method: 'POST',
        body: JSON.stringify({ entryMethod: method, rawInput })
      });
      state.activeSession = d.session;
      state.lastPointRefIso = d.lastPointReferenceIso;
      state.openedEntry = d;
      clearMedia();

      $('#entry-heading').textContent = `Point ${d.pointNo}`;
      $('#entry-method-badge').textContent = d.entryMethod === 'qr' ? 'QR' : 'Manual';
      $('#entry-datetime').value = fmtDateTime(d.openedAt);
      $('#entry-officer').value = `${d.officer.officerName} (${d.officer.userId})`;

      const loc = $('#entry-location');
      if (d.scanLocation) {
        loc.value = `Point ${d.pointNo} — ${d.scanLocation}`;
        loc.readOnly = true;
        loc.classList.add('locked');
      } else {
        loc.value = '';
        loc.readOnly = false;
        loc.classList.remove('locked');
      }

      $('#entry-remarks').value = '';
      $('#entry-error').hidden = true;
      $('#manual-entry-form').reset();
      updateManualPreview();
      nav('entry');
    } catch (err) { toast(err.message, 'err'); }
  }

  function clearMedia() {
    if (state.mediaPreviewUrl) URL.revokeObjectURL(state.mediaPreviewUrl);
    state.mediaPreviewUrl = null; state.mediaFile = null;
    $('#entry-photo-input').value = ''; $('#entry-video-input').value = '';
    $('#entry-media-preview').hidden = true;
    $('#entry-img-preview').hidden = true; $('#entry-vid-preview').hidden = true;
  }

  function setMedia(file) {
    if (!file) return;
    clearMedia();
    state.mediaFile = file;
    state.mediaPreviewUrl = URL.createObjectURL(file);
    const isVid = file.type.startsWith('video/');
    $('#entry-media-preview').hidden = false;
    $('#entry-img-preview').hidden = isVid;
    $('#entry-vid-preview').hidden = !isVid;
    if (isVid) $('#entry-vid-preview').src = state.mediaPreviewUrl;
    else $('#entry-img-preview').src = state.mediaPreviewUrl;
    $('#entry-media-filename').textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
  }

  async function loadRecords() {
    const d = await api('/api/records');
    state.dateGroups = d.dateGroups || [];
    if (d.drive?.spreadsheetUrl) $('#records-sheet-link').href = d.drive.spreadsheetUrl;
    renderRecords($('#records-search').value.trim());
    nav('records');
  }

  function downloadSessionCsv(session) {
    const headers = ['Date', 'Officer', 'Point', 'Location', 'Status', 'Time Taken', 'Checked At', 'Method', 'Remarks', 'Media Link'];
    const rows = session.entries.map((e) => [
      session.patrolDate, `${session.officerName} (${session.officerId})`, `Point ${e.pointNo}`, e.scanLocation,
      'Completed', fmtDur(e.pointDurationSec), fmtTime(e.submittedAt), e.entryMethod === 'qr' ? 'QR' : 'Manual',
      e.remarks || '', e.mediaDriveUrl || ''
    ]);
    rows.push(['TOTAL', `${session.officerName}`, `${session.entries.length} Points`, '', session.status === 'completed' ? 'Completed' : 'Active', fmtDur(session.totalDurationSec), `${fmtTime(session.startedAt)} - ${fmtTime(session.completedAt)}`, '', '', '']);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Patrol_Report_${session.patrolDate}_${session.officerId}.csv`;
    a.click();
  }

  function renderRecords(filter = '') {
    const q = filter.toLowerCase();
    const groups = state.dateGroups.map((g) => {
      if (!q) return g;
      if (g.patrolDate.includes(q) || fmtDateLabel(g.patrolDate).toLowerCase().includes(q)) return g;
      const sessions = g.sessions.filter((s) =>
        s.officerName.toLowerCase().includes(q) || s.officerId.toLowerCase().includes(q) ||
        s.entries.some((e) => `point ${e.pointNo}`.includes(q) || e.scanLocation.toLowerCase().includes(q) || (e.remarks || '').toLowerCase().includes(q))
      );
      return sessions.length ? { ...g, sessions } : null;
    }).filter(Boolean);

    const wrap = $('#records-accordion');
    if (!groups.length) {
      wrap.innerHTML = `<div class="empty-box">No records found.</div>`;
      return;
    }

    const sessionLookup = new Map();
    wrap.innerHTML = groups.map((g, idx) => `
      <details class="date-item" ${idx === 0 ? 'open' : ''}>
        <summary>
          <span class="date-label">${esc(fmtDateLabel(g.patrolDate))}</span>
          <span class="date-pills">
            <span class="pill pill-green">${g.totalPointsCompleted} Checked</span>
            <span class="pill pill-blue tabular-nums">Total: ${esc(fmtDur(g.totalDurationSec))}</span>
          </span>
        </summary>
        <div class="report-wrap">
          ${g.sessions.map((s) => {
            sessionLookup.set(s.id, s);
            return `
            <article class="report-card">
              <div class="report-head">
                <strong>Patrol Report — ${esc(s.officerName)} (${esc(s.officerId)})</strong>
                <div class="head-btns report-print-hide">
                  <button type="button" class="btn btn-outline btn-sm btn-csv" data-sid="${esc(s.id)}">CSV</button>
                  <button type="button" class="btn btn-outline btn-sm btn-print">Print</button>
                </div>
              </div>
              <div class="report-summary-grid">
                <div><small>Date</small><strong>${esc(fmtDateLabel(s.patrolDate))}</strong></div>
                <div><small>Start – End</small><strong class="tabular-nums">${esc(fmtTime(s.startedAt))} – ${s.completedAt ? esc(fmtTime(s.completedAt)) : 'Active'}</strong></div>
                <div><small>Total Time Taken</small><strong class="tabular-nums">${esc(fmtDur(s.totalDurationSec))}</strong></div>
                <div><small>Status</small><strong>${s.status === 'completed' ? 'Completed' : 'In Progress'} (${s.entries.length} ${s.entries.length === 1 ? 'pt' : 'pts'})</strong></div>
              </div>
              <div class="report-table-scroll">
                <table class="report-table">
                  <thead>
                    <tr>
                      <th>Point</th>
                      <th>Location</th>
                      <th>Status</th>
                      <th>Time Taken</th>
                      <th>Time</th>
                      <th>Remarks</th>
                      <th>Media</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${s.entries.length ? s.entries.map((e) => `
                      <tr>
                        <td><strong>Point ${esc(e.pointNo)}</strong></td>
                        <td>${esc(e.scanLocation)}</td>
                        <td><span class="pill pill-green">Completed</span></td>
                        <td class="tabular-nums"><strong>${esc(fmtDur(e.pointDurationSec))}</strong></td>
                        <td class="tabular-nums">${esc(fmtTime(e.submittedAt))}</td>
                        <td>${esc(e.remarks || '—')}</td>
                        <td>
                          ${e.mediaLocalUrl
                            ? (e.mediaType === 'video'
                              ? `<a class="media-link" href="${esc(e.mediaDriveUrl || e.mediaLocalUrl)}" target="_blank" rel="noopener">Video ↗</a>`
                              : `<a href="${esc(e.mediaDriveUrl || e.mediaLocalUrl)}" target="_blank" rel="noopener"><img class="report-thumb" src="${esc(e.mediaLocalUrl)}" alt="Point ${esc(e.pointNo)}"></a>`)
                            : (e.mediaDriveUrl ? `<a class="media-link" href="${esc(e.mediaDriveUrl)}" target="_blank" rel="noopener">Drive ↗</a>` : '—')}
                        </td>
                      </tr>
                    `).join('') : `<tr><td colspan="7">No points checked.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </article>`;
          }).join('')}
        </div>
      </details>
    `).join('');

    wrap.querySelectorAll('.btn-csv').forEach((b) => b.addEventListener('click', () => {
      const s = sessionLookup.get(b.dataset.sid);
      if (s) downloadSessionCsv(s);
    }));
    wrap.querySelectorAll('.btn-print').forEach((b) => b.addEventListener('click', () => window.print()));
  }

  // QR Scanner
  async function startQrScan() {
    const dlg = $('#qr-scanner-dialog');
    const video = $('#qr-video');
    dlg.showModal();
    $('#qr-scanner-status').textContent = 'Starting camera...';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      state.qrStream = stream; video.srcObject = stream; await video.play();
      $('#qr-scanner-status').textContent = 'Scan QR code';
      const det = typeof window.BarcodeDetector === 'function' ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      const c = $('#qr-canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
      const tick = async () => {
        if (!state.qrStream) return;
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          let code = null;
          if (det) { try { const r = await det.detect(video); if (r[0]) code = r[0].rawValue; } catch {} }
          if (!code && typeof window.jsQR === 'function') {
            c.width = video.videoWidth; c.height = video.videoHeight; ctx.drawImage(video, 0, 0);
            const d = window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
            if (d?.data) code = d.data;
          }
          if (code) { dlg.close(); openEntry('qr', code); return; }
        }
        state.qrRaf = requestAnimationFrame(tick);
      };
      state.qrRaf = requestAnimationFrame(tick);
    } catch { $('#qr-scanner-status').textContent = 'Camera unavailable. Use QR Image or Manual.'; }
  }

  function stopQrScan() {
    if (state.qrRaf) { cancelAnimationFrame(state.qrRaf); state.qrRaf = null; }
    if (state.qrStream) { state.qrStream.getTracks().forEach((t) => t.stop()); state.qrStream = null; }
    $('#qr-video').srcObject = null;
  }

  async function decodeQrImage(file) {
    if (!file || typeof window.jsQR !== 'function') return;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      const d = window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      if (!d?.data) { toast('No QR found', 'err'); return; }
      if ($('#qr-scanner-dialog').open) $('#qr-scanner-dialog').close();
      openEntry('qr', d.data);
    } finally { URL.revokeObjectURL(url); }
  }

  async function openCamera() {
    const dlg = $('#camera-dialog'), video = $('#capture-video');
    dlg.showModal();
    $('#btn-rec-video').hidden = false; $('#btn-stop-video').hidden = true;
    $('#camera-status').textContent = 'Starting camera...';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: true })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false }));
      state.camStream = stream; video.srcObject = stream; await video.play();
      $('#camera-status').textContent = 'Ready';
    } catch { $('#camera-status').textContent = 'Camera unavailable.'; }
  }

  function stopCamera() {
    if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
    state.recorder = null;
    if (state.camStream) { state.camStream.getTracks().forEach((t) => t.stop()); state.camStream = null; }
    $('#capture-video').srcObject = null;
  }

  function initEvents() {
    window.addEventListener('online', checkHealth);
    window.addEventListener('offline', () => setOnline(false));
    $('#btn-retry-online').addEventListener('click', checkHealth);

    $$('[data-close-dialog]').forEach((b) => b.addEventListener('click', () => document.getElementById(b.dataset.closeDialog)?.close()));
    $('#qr-scanner-dialog').addEventListener('close', () => { stopQrScan(); $('#qr-scanner-dialog').returnValue = ''; });
    $('#camera-dialog').addEventListener('close', () => { stopCamera(); $('#camera-dialog').returnValue = ''; });

    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('#login-server-error').hidden = true;
      if (!e.currentTarget.checkValidity()) { e.currentTarget.reportValidity(); return; }
      const btn = $('#btn-login-submit'); btn.disabled = true; btn.textContent = '...';
      try {
        const d = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ userId: $('#login-userid').value.trim(), password: $('#login-password').value })
        });
        state.token = d.token; sessionStorage.setItem('patrol_auth_token', d.token);
        $('#login-password').value = '';
        await loadHome();
      } catch (err) {
        $('#login-server-error').textContent = err.message;
        $('#login-server-error').hidden = false;
      } finally { btn.disabled = false; btn.textContent = 'LOGIN'; }
    });

    $('#toggle-password').addEventListener('click', () => {
      const pw = $('#login-password');
      const show = pw.type === 'text';
      pw.type = show ? 'password' : 'text';
      $('#toggle-password').textContent = show ? 'Show' : 'Hide';
    });

    $$('.demo-row .link-btn').forEach((b) => b.addEventListener('click', () => {
      $('#login-userid').value = b.dataset.uid;
      $('#login-password').value = b.dataset.pw;
    }));

    $('#btn-back').addEventListener('click', () => {
      if (state.screen === 'entry') { state.openedEntry = null; clearMedia(); loadPatrol(); }
      else loadHome();
    });
    $('#btn-logout').addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
      state.token = ''; state.officer = null; sessionStorage.removeItem('patrol_auth_token');
      nav('login');
    });

    $('#nav-patrol').addEventListener('click', loadPatrol);
    $('#nav-records').addEventListener('click', loadRecords);

    $('#btn-open-qr-sheet').addEventListener('click', async () => {
      try {
        const d = await api('/api/checkpoints/qr-codes');
        $('#qr-sheet-grid').innerHTML = d.items.map((i) => `
          <div class="qr-card">
            <img src="${i.qrDataUrl}" alt="${esc(i.qrCode)}">
            <strong>Point ${esc(i.pointNo)} (${esc(i.qrCode)})</strong>
            <span>${esc(i.locationName)}</span>
            <a class="btn btn-outline btn-sm" href="${i.qrDataUrl}" download="${esc(i.qrCode)}.png">Download</a>
          </div>`).join('');
        $('#qr-sheet-dialog').showModal();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-print-qrs').addEventListener('click', () => window.print());

    // Single Start / End Toggle Button
    $('#btn-patrol-toggle').addEventListener('click', async () => {
      if (!state.activeSession) {
        try {
          const d = await api('/api/patrol/start', { method: 'POST' });
          state.activeSession = d.session; state.activeEntries = d.entries || []; state.lastPointRefIso = d.session.startedAt;
          renderPatrol(); toast('Patrol started', 'ok');
        } catch (err) { toast(err.message, 'err'); }
      } else {
        const sec = Math.max(1, Math.floor((nowMs() - new Date(state.activeSession.startedAt).getTime()) / 1000));
        $('#complete-dialog-summary').textContent = `Checked: ${state.activeEntries.length} point(s) • Total Time: ${fmtDur(sec)}`;
        $('#complete-patrol-dialog').showModal();
      }
    });

    $('#complete-patrol-dialog').addEventListener('close', async () => {
      const v = $('#complete-patrol-dialog').returnValue; $('#complete-patrol-dialog').returnValue = '';
      if (v !== 'confirm') return;
      try {
        const d = await api('/api/patrol/complete', { method: 'POST' });
        state.activeSession = null; state.activeEntries = []; state.lastPointRefIso = null;
        toast(`Completed • ${fmtDur(d.session.totalDurationSec)}`, 'ok');
        await loadRecords();
      } catch (err) { toast(err.message, 'err'); }
    });

    $('#btn-scan-qr').addEventListener('click', startQrScan);
    $('#qr-image-input').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; decodeQrImage(f); });
    $('#qr-dialog-image-input').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; decodeQrImage(f); });
    $('#manual-point-input').addEventListener('input', updateManualPreview);
    $('#manual-entry-form').addEventListener('submit', (e) => {
      e.preventDefault();
      updateManualPreview();
      if (!e.currentTarget.checkValidity()) { e.currentTarget.reportValidity(); return; }
      openEntry('manual', $('#manual-point-input').value.trim());
    });

    $('#entry-photo-input').addEventListener('change', (e) => setMedia(e.target.files?.[0]));
    $('#entry-video-input').addEventListener('change', (e) => setMedia(e.target.files?.[0]));
    $('#btn-clear-media').addEventListener('click', clearMedia);
    $('#btn-live-camera').addEventListener('click', openCamera);
    $('#btn-snap-photo').addEventListener('click', () => {
      const v = $('#capture-video'); if (!state.camStream || !v.videoWidth) return;
      const c = $('#capture-canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      c.toBlob((b) => { if (b) setMedia(new File([b], `point_${state.openedEntry?.pointNo || 'img'}.jpg`, { type: 'image/jpeg' })); $('#camera-dialog').close(); }, 'image/jpeg', 0.85);
    });
    $('#btn-rec-video').addEventListener('click', () => {
      if (!state.camStream || typeof MediaRecorder === 'undefined') return;
      state.chunks = [];
      const rec = new MediaRecorder(state.camStream); state.recorder = rec;
      rec.ondataavailable = (e) => { if (e.data.size) state.chunks.push(e.data); };
      rec.onstop = () => {
        if (state.chunks.length) setMedia(new File([new Blob(state.chunks, { type: rec.mimeType || 'video/webm' })], `point_${state.openedEntry?.pointNo || 'vid'}.webm`, { type: rec.mimeType || 'video/webm' }));
        $('#camera-dialog').close();
      };
      rec.start(); $('#btn-rec-video').hidden = true; $('#btn-stop-video').hidden = false; $('#camera-status').textContent = 'Recording...';
    });
    $('#btn-stop-video').addEventListener('click', () => { if (state.recorder?.state !== 'inactive') state.recorder.stop(); });
    $('#btn-cancel-entry').addEventListener('click', () => { state.openedEntry = null; clearMedia(); loadPatrol(); });

    $('#point-entry-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.openedEntry) return;
      if (!e.currentTarget.checkValidity()) { e.currentTarget.reportValidity(); return; }
      const btn = $('#btn-submit-entry'); btn.disabled = true; btn.textContent = 'Saving...';
      try {
        const fd = new FormData();
        fd.append('openToken', state.openedEntry.openToken);
        fd.append('remarks', $('#entry-remarks').value.trim());
        if (!state.openedEntry.scanLocation) fd.append('customLocation', $('#entry-location').value.trim());
        if (state.mediaFile) fd.append('media', state.mediaFile);
        const d = await api('/api/patrol/point/submit', { method: 'POST', body: fd });
        state.activeSession = d.session; state.activeEntries = d.entries || []; state.lastPointRefIso = d.entry.submittedAt;
        state.openedEntry = null; clearMedia();
        await loadPatrol();
        toast(`Point ${d.entry.pointNo} checked (${fmtDur(d.entry.pointDurationSec)})`, 'ok');
      } catch (err) {
        $('#entry-error').textContent = err.message; $('#entry-error').hidden = false;
      } finally { btn.disabled = false; btn.textContent = 'CHECKED'; }
    });

    $('#records-search').addEventListener('input', (e) => renderRecords(e.target.value));
    $('#btn-records-sync').addEventListener('click', async () => {
      try { await api('/api/drive/sync', { method: 'POST' }); await loadRecords(); toast('Synced', 'ok'); }
      catch (err) { toast(err.message, 'err'); }
    });
  }

  setInterval(() => {
    const t = nowMs();
    if (state.screen === 'home') $('#home-clock').textContent = fmtDateTime(new Date(t).toISOString());
    if (state.activeSession) {
      const total = Math.max(0, Math.floor((t - new Date(state.activeSession.startedAt).getTime()) / 1000));
      const leg = Math.max(0, Math.floor((t - new Date(state.lastPointRefIso || state.activeSession.startedAt).getTime()) / 1000));
      if (state.screen === 'patrol') {
        $('#patrol-total-timer').textContent = fmtWatch(total, true);
        $('#patrol-leg-timer').textContent = fmtWatch(leg, false);
      }
      if (state.screen === 'entry' && state.openedEntry) {
        const insp = Math.max(0, Math.floor((t - new Date(state.openedEntry.openedAt).getTime()) / 1000));
        $('#entry-point-timer').textContent = fmtWatch(leg, false);
        $('#entry-inspect-timer').textContent = fmtWatch(insp, false);
        $('#entry-total-timer').textContent = fmtWatch(total, true);
      }
    }
  }, 1000);

  async function init() {
    initEvents();
    setInterval(checkHealth, 20000);
    const ok = await checkHealth();
    if (!ok) { setOnline(false); return; }
    if (state.token) {
      try { await loadHome(); return; } catch {}
    }
    nav('login');
  }

  init();
})();
