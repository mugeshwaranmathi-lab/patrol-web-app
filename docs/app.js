(() => {
  'use strict';

  const BASE_CFG = window.PATROL_CONFIG || {};
  const LOCAL_CFG_KEY = 'patrol_cloud_cfg_v2';
  const LOCAL_DATA_KEY = 'patrol_fallback_data_v1';

  const QR_SVGS = {
    'PT-01': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtMSAwaDNtMyAwaDdNMSAyLjVoMW01IDBoMW0xIDBoMm0yIDBoMW0xIDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTEgMGgxbTEgMGgxbTEgMGgxbTEgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtMiAwaDJtMSAwaDFtMSAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0xIDBoMW0xIDBoMW0xIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTIgMGgxbTEgMGgybTEgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNMTAgOC41aDFtMSAwaDJNMSA5LjVoMW0yIDBoOG0xIDBoMm0yIDBoMW0xIDBoM00xIDEwLjVoMW0xIDBoMW0yIDBoMW0xIDBoMW0xIDBoMW0yIDBoMW0xIDBoMW0xIDBoMk0yIDExLjVoNG0xIDBoMW0xIDBoM20yIDBoMm0xIDBoMm0yIDBoMU0yIDEyLjVoMW0yIDBoMm0xIDBoM20xIDBoMW02IDBoMU0yIDEzLjVoMW0zIDBoMm0xIDBoMW0xIDBoMW0zIDBoMW0yIDBoMW0xIDBoMU05IDE0LjVoMm0xIDBoMm0yIDBoMW0zIDBoMk0xIDE1LjVoN20xIDBoMW0xIDBoMW0xIDBoNW0zIDBoMU0xIDE2LjVoMW01IDBoMW0xIDBoMW0xIDBoNG0xIDBoMm0xIDBoMU0xIDE3LjVoMW0xIDBoM20xIDBoMW0xIDBoMm0xIDBoMm0xIDBoMm0xIDBoMm0xIDBoMU0xIDE4LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0yIDBoMm0zIDBoMk0xIDE5LjVoMW0xIDBoM20xIDBoMW0zIDBoMW0zIDBoMW0yIDBoNE0xIDIwLjVoMW01IDBoMW0yIDBoMW0zIDBoMm0xIDBoMW0xIDBoMk0xIDIxLjVoN20xIDBoMW0xIDBoMm02IDBoMiIvPjwvc3ZnPgo=',
    'PT-02': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtNCAwaDJtMSAwaDdNMSAyLjVoMW01IDBoMW03IDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTEgMGg0bTIgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtMSAwaDFtMSAwaDNtMSAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0yIDBoMm0xIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTEgMGgxbTMgMGgxbTEgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNOSA4LjVoMm0xIDBoMk0xIDkuNWgxbTEgMGg1bTIgMGgybTEgMGgxbTEgMGg1TTEgMTAuNWgybTEgMGgybTQgMGgxbTIgMGgxbTIgMGgxbTEgMGgxbTIgMGgxTTIgMTEuNWg5bTEgMGgxbTEgMGgxbTIgMGgxTTEgMTIuNWgxbTIgMGgzbTEgMGgybTYgMGg0TTEgMTMuNWgxbTEgMGgxbTEgMGgxbTEgMGgxbTEgMGgxbTIgMGgxbTEgMGgxbTIgMGgxbTMgMGgxTTkgMTQuNWgxbTEgMGg1TTEgMTUuNWg3bTUgMGgxbTEgMGgybTMgMGgyTTEgMTYuNWgxbTUgMGgxbTEgMGgxbTEgMGg1bTMgMGgxbTEgMGgxTTEgMTcuNWgxbTEgMGgzbTEgMGgxbTEgMGgxbTEgMGgxbTEgMGgxbTIgMGgxbTEgMGgyTTEgMTguNWgxbTEgMGgzbTEgMGgxbTEgMGgybTIgMGgxbTIgMGgxbTIgMGgxTTEgMTkuNWgxbTEgMGgzbTEgMGgxbTEgMGg0bTEgMGgxbTIgMGgxbTEgMGgxTTEgMjAuNWgxbTUgMGgxbTIgMGgybTQgMGgybTEgMGgxbTEgMGgxTTEgMjEuNWg3bTEgMGgxbTEgMGgybTEgMGgxbTIgMGgxbTEgMGgxIi8+PC9zdmc+Cg==',
    'PT-03': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtMSAwaDFtNSAwaDdNMSAyLjVoMW01IDBoMW0xIDBoMW0xIDBoMm0yIDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTEgMGgzbTEgMGgxbTEgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtMiAwaDFtNCAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0xIDBoMW0xIDBoMW0xIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTQgMGgybTEgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNMTEgOC41aDNNMSA5LjVoMW0yIDBoOG0xIDBoMm0yIDBoMW0xIDBoM00xIDEwLjVoM20xIDBoMm0yIDBoMm0yIDBoMW0xIDBoMW0xIDBoMk0xIDExLjVoMW0yIDBoMm0xIDBoMW0xIDBoMW0xIDBoMW0yIDBoMm0xIDBoMm0yIDBoMU0yIDEyLjVoM20xIDBoMW0xIDBoMW0xIDBoM202IDBoMU0zIDEzLjVoMW0yIDBoMm0zIDBoMW0zIDBoMW0yIDBoMW0xIDBoMU05IDE0LjVoMW0xIDBoM20yIDBoMW0zIDBoMk0xIDE1LjVoN20xIDBoMW0zIDBoNW0zIDBoMU0xIDE2LjVoMW01IDBoMW0xIDBoMW0yIDBoM20xIDBoMm0xIDBoMU0xIDE3LjVoMW0xIDBoM20xIDBoMW0xIDBoMm0xIDBoMm0xIDBoMm0yIDBoMW0xIDBoMU0xIDE4LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0xIDBoM20zIDBoMk0xIDE5LjVoMW0xIDBoM20xIDBoMW0yIDBoMW00IDBoMW0yIDBoNE0xIDIwLjVoMW01IDBoMW02IDBoMm0xIDBoMW0xIDBoMk0xIDIxLjVoN20xIDBoMW0yIDBoMW02IDBoMiIvPjwvc3ZnPgo=',
    'PT-04': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtMSAwaDFtMSAwaDNtMSAwaDdNMSAyLjVoMW01IDBoMW0xIDBoMm0yIDBoMW0xIDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTEgMGgxbTIgMGgxbTIgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtMyAwaDJtMiAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0zIDBoMW0xIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTIgMGgxbTEgMGgybTEgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNMTAgOC41aDFtMSAwaDJNMSA5LjVoMW0yIDBoN20yIDBoMm0yIDBoMW0xIDBoM00zIDEwLjVoMW0xIDBoMm0yIDBoMW0xIDBoMW0xIDBoMW0xIDBoMW0xIDBoMk0yIDExLjVoMm0xIDBoMW0xIDBoNW0yIDBoMm0xIDBoMm0yIDBoMU0xIDEyLjVoM20xIDBoMm0zIDBoMW0xIDBoMW02IDBoMU00IDEzLjVoMW0xIDBoMm0xIDBoMW0xIDBoMW0zIDBoMW0yIDBoMW0xIDBoMU05IDE0LjVoNW0yIDBoMW0zIDBoMk0xIDE1LjVoN20xIDBoMW0zIDBoNW0zIDBoMU0xIDE2LjVoMW01IDBoMW0xIDBoMW0yIDBoM20xIDBoMm0xIDBoMU0xIDE3LjVoMW0xIDBoM20xIDBoMW0xIDBoNW0xIDBoMm0xIDBoMW0yIDBoMU0xIDE4LjVoMW0xIDBoM20xIDBoMW0xIDBoMm0xIDBoMm0zIDBoM00xIDE5LjVoMW0xIDBoM20xIDBoMW0yIDBoMW00IDBoMW0yIDBoNE0xIDIwLjVoMW01IDBoMW0yIDBoMm0yIDBoMm0xIDBoMW0xIDBoMk0xIDIxLjVoN20xIDBoNG02IDBoMiIvPjwvc3ZnPgo=',
    'PT-05': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtMSAwaDFtMSAwaDFtMyAwaDdNMSAyLjVoMW01IDBoMW0xIDBoMW0xIDBoMW0zIDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTIgMGgybTMgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtMSAwaDJtMiAwaDFtMSAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0yIDBoMm0zIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTMgMGgxbTMgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNOSA4LjVoM00xIDkuNWgxbTEgMGgybTEgMGgzbTIgMGgxbTMgMGgxbTIgMGgxbTEgMGgyTTQgMTAuNWgybTUgMGgxbTEgMGgxbTIgMGgxbTEgMGgxbTIgMGgxTTMgMTEuNWgzbTEgMGgxbTIgMGgxbTIgMGg3bTEgMGgxTTEgMTIuNWgybTEgMGgzbTEgMGgzbTIgMGgybTMgMGgxbTEgMGgxTTEgMTMuNWgxbTIgMGgybTEgMGgxbTQgMGgxbTEgMGgxbTIgMGgxbTMgMGgxTTkgMTQuNWgxbTEgMGgxbTIgMGgxbTEgMGgxbTEgMGgybTEgMGgxTTEgMTUuNWg3bTEgMGgzbTIgMGgybTEgMGgxbTEgMGgxbTEgMGgxTTEgMTYuNWgxbTUgMGgxbTEgMGgxbTEgMGg1bTMgMGgxbTEgMGgxTTEgMTcuNWgxbTEgMGgzbTEgMGgxbTIgMGgxbTEgMGgxbTIgMGgxbTIgMGgybTEgMGgxTTEgMTguNWgxbTEgMGgzbTEgMGgxbTEgMGgybTMgMGgxbTIgMGgxbTEgMGgyTTEgMTkuNWgxbTEgMGgzbTEgMGgxbTEgMGg0bTEgMGgxbTIgMGgxbTEgMGgxTTEgMjAuNWgxbTUgMGgxbTIgMGgxbTEgMGgybTEgMGgxbTEgMGgyTTEgMjEuNWg3bTEgMGgxbTEgMGgzbTIgMGgxbTMgMGgxIi8+PC9zdmc+Cg==',
    'PT-06': 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjAiIGhlaWdodD0iMTYwIiB2aWV3Qm94PSIwIDAgMjMgMjMiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMGgyM3YyM0gweiIvPjxwYXRoIHN0cm9rZT0iIzBmMTcyYSIgZD0iTTEgMS41aDdtMSAwaDJtMSAwaDJtMSAwaDdNMSAyLjVoMW01IDBoMW0xIDBoMW0xIDBoMm0yIDBoMW01IDBoMU0xIDMuNWgxbTEgMGgzbTEgMGgxbTEgMGgybTEgMGgxbTIgMGgxbTEgMGgzbTEgMGgxTTEgNC41aDFtMSAwaDNtMSAwaDFtNCAwaDJtMSAwaDFtMSAwaDNtMSAwaDFNMSA1LjVoMW0xIDBoM20xIDBoMW0xIDBoMW0zIDBoMW0xIDBoMW0xIDBoM20xIDBoMU0xIDYuNWgxbTUgMGgxbTQgMGgybTEgMGgxbTUgMGgxTTEgNy41aDdtMSAwaDFtMSAwaDFtMSAwaDFtMSAwaDdNMTEgOC41aDNNMSA5LjVoMW0yIDBoN20yIDBoMm0yIDBoMW0xIDBoM00yIDEwLjVoMm0yIDBoMW0xIDBoMW0yIDBoMW0xIDBoMW0xIDBoMW0xIDBoMk0xIDExLjVoMW0zIDBoMW0xIDBoM20xIDBoMW0yIDBoMm0xIDBoMm0yIDBoMU0xIDEyLjVoMm0xIDBoMW0xIDBoMW0yIDBoNG02IDBoMU0yIDEzLjVoM20xIDBoMm0zIDBoMW0zIDBoMW0yIDBoMW0xIDBoMU05IDE0LjVoMW0yIDBoMm0yIDBoMW0zIDBoMk0xIDE1LjVoN20xIDBoMW0xIDBoMW0xIDBoNW0zIDBoMU0xIDE2LjVoMW01IDBoMW0xIDBoMW0xIDBoNG0xIDBoMm0xIDBoMU0xIDE3LjVoMW0xIDBoM20xIDBoMW0xIDBoNW0xIDBoMm00IDBoMU0xIDE4LjVoMW0xIDBoM20xIDBoMW0xIDBoNW0zIDBoM00xIDE5LjVoMW0xIDBoM20xIDBoMW0zIDBoMW0zIDBoMW0yIDBoNE0xIDIwLjVoMW01IDBoMW0zIDBoMW0yIDBoMm0xIDBoMW0xIDBoMk0xIDIxLjVoN20xIDBoMm0xIDBoMW02IDBoMiIvPjwvc3ZnPgo='
  };

  function getCloudConfig() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LOCAL_CFG_KEY) || '{}'); } catch {}
    return {
      driveApiUrl: (saved.driveApiUrl || BASE_CFG.driveApiUrl || '').trim(),
      driveSheetUrl: BASE_CFG.driveSheetUrl || 'https://docs.google.com/spreadsheets/d/1pZ2xnthIkQ4c7C5giY6T8ti4PlDXGFZ9TyjNObbpAW8/edit',
      supabaseUrl: (BASE_CFG.supabaseUrl || 'https://dbhkvblvlqladakbnzdk.supabase.co').replace(/\/$/, ''),
      supabaseAnonKey: (saved.supabaseAnonKey || BASE_CFG.supabaseAnonKey || '').trim()
    };
  }

  function getStorageMode() {
    const cfg = getCloudConfig();
    if (cfg.driveApiUrl) return 'drive';
    if (cfg.supabaseUrl && cfg.supabaseAnonKey) return 'supabase';
    return 'local';
  }

  const DEFAULT_LOCAL = {
    officers: [
      { userId: 'OFF-101', officerName: 'Officer Mugeshwaran', password: 'patrol123', role: 'officer' },
      { userId: 'OFF-102', officerName: 'Officer Ravi Kumar', password: 'patrol123', role: 'officer' },
      { userId: 'SUP-01', officerName: 'Supervisor Admin', password: 'admin123', role: 'supervisor' }
    ],
    checkpoints: [
      { pointNo: '01', qrCode: 'PT-01', locationName: 'Main Gate — Entrance Security' },
      { pointNo: '02', qrCode: 'PT-02', locationName: 'North Perimeter Fence' },
      { pointNo: '03', qrCode: 'PT-03', locationName: 'Generator & Utility Room' },
      { pointNo: '04', qrCode: 'PT-04', locationName: 'Warehouse Loading Bay' },
      { pointNo: '05', qrCode: 'PT-05', locationName: 'South Parking Deck' },
      { pointNo: '06', qrCode: 'PT-06', locationName: 'Back Gate — Rear Exit' }
    ],
    sessions: [],
    entries: []
  };

  function loadLocalData() {
    try { const r = localStorage.getItem(LOCAL_DATA_KEY); if (r) return JSON.parse(r); } catch {}
    return structuredClone(DEFAULT_LOCAL);
  }
  let localData = loadLocalData();
  const saveLocalData = () => { try { localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(localData)); } catch {} };

  const state = {
    token: sessionStorage.getItem('patrol_cloud_token') || '',
    officer: null,
    screen: 'login',
    serverOffsetMs: 0,
    checkpoints: DEFAULT_LOCAL.checkpoints,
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
    if (durFmt) { const p = {}; if (h > 0) p.hours = h; if (m > 0 || h > 0) p.minutes = m; p.seconds = s; return durFmt.format(p); }
    return h > 0 ? `${h}h ${m}m ${s}s` : m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  function fmtWatch(totalSec, hours = true) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (hours || h > 0) ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  const fmtDateTime = (iso) => iso ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(iso)) : '—';
  const fmtTime = (iso) => iso ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(iso)) : '—';
  const fmtDateKey = (dt = new Date()) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const fmtDateLabel = (k) => { const [y, m, d] = k.split('-').map(Number); return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d)); };
  const normPoint = (raw) => { const d = String(raw || '').replace(/\D/g, ''); if (!d) return ''; const n = parseInt(d, 10); return n < 10 ? `0${n}` : String(n); };
  const nowMs = () => Date.now() + state.serverOffsetMs;

  let toastT;
  function toast(msg, kind = '') {
    const el = $('#toast'); el.textContent = msg; el.className = `toast ${kind}`; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function setOnline(online) {
    $('#online-pill').classList.toggle('is-online', online);
    $('#online-pill').classList.toggle('is-offline', !online);
    $('#online-pill-text').textContent = online ? 'Online' : 'Offline';
    const dlg = $('#offline-dialog');
    if (!online && !dlg.open) dlg.showModal();
    if (online && dlg.open) dlg.close();
  }

  // ==================== 1. GOOGLE DRIVE APPS SCRIPT BACKEND ====================
  async function driveCall(action, payload = {}) {
    if (!navigator.onLine) { setOnline(false); throw new Error('No internet connection.'); }
    const cfg = getCloudConfig();
    let res;
    try {
      res = await fetch(cfg.driveApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, token: state.token, ...payload }),
        redirect: 'follow',
        cache: 'no-store'
      });
    } catch {
      setOnline(false);
      throw new Error('Cannot reach Google Drive storage.');
    }
    setOnline(true);
    const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
    if (!data.ok) {
      const msg = data.error || 'Request failed';
      if (msg.toLowerCase().includes('unauthorized') && action !== 'login') {
        state.token = ''; state.officer = null; sessionStorage.removeItem('patrol_cloud_token');
        nav('login');
      }
      throw new Error(msg);
    }
    return data;
  }

  // ==================== 2. SUPABASE RPC BACKEND (OPTIONAL) ====================
  async function supaRpc(fnName, args = {}) {
    if (!navigator.onLine) { setOnline(false); throw new Error('No internet connection.'); }
    const cfg = getCloudConfig();
    let res;
    try {
      res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: `Bearer ${cfg.supabaseAnonKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(args),
        cache: 'no-store'
      });
    } catch {
      setOnline(false);
      throw new Error('Cannot reach server.');
    }
    setOnline(true);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.message || data.error_description || 'Request failed';
      if (msg.toLowerCase().includes('unauthorized') && fnName !== 'rpc_patrol_login') {
        state.token = ''; state.officer = null; sessionStorage.removeItem('patrol_cloud_token');
        nav('login');
      }
      throw new Error(msg);
    }
    return data;
  }

  async function uploadMediaToSupabase(file, pointNo) {
    const cfg = getCloudConfig();
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const objPath = `${fmtDateKey()}/pt${pointNo}_${Date.now()}_${Math.random().toString(16).slice(2, 6)}.${ext}`;
    const res = await fetch(`${cfg.supabaseUrl}/storage/v1/object/patrol-media/${objPath}`, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${cfg.supabaseAnonKey}`,
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'false'
      },
      body: file
    });
    if (!res.ok) throw new Error('Media upload failed');
    return `${cfg.supabaseUrl}/storage/v1/object/public/patrol-media/${objPath}`;
  }

  // Compress large phone photos neatly before uploading to Google Drive
  async function prepareMediaForDrive(file) {
    if (file.type.startsWith('image/')) {
      try {
        const url = URL.createObjectURL(file);
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
        URL.revokeObjectURL(url);
        const maxSide = 1280;
        let w = img.naturalWidth, h = img.naturalHeight;
        if (w > maxSide || h > maxSide) {
          const scale = maxSide / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', 0.82);
        return { base64: dataUrl.split(',')[1], mimeType: 'image/jpeg', filename: file.name.replace(/\.[^.]+$/, '') + '.jpg' };
      } catch {}
    }
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(file);
    });
    return { base64, mimeType: file.type || 'application/octet-stream', filename: file.name };
  }

  function groupRecords(sessions, entries) {
    const bySession = new Map();
    for (const e of entries) {
      if (!bySession.has(e.sessionId)) bySession.set(e.sessionId, []);
      bySession.get(e.sessionId).push(e);
    }
    const byDate = new Map();
    for (const s of sessions) {
      const sEntries = (bySession.get(s.id) || []).sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
      if (!byDate.has(s.patrolDate)) byDate.set(s.patrolDate, { patrolDate: s.patrolDate, totalPointsCompleted: 0, totalDurationSec: 0, sessions: [] });
      const g = byDate.get(s.patrolDate);
      g.sessions.push({ ...s, entries: sEntries });
      g.totalPointsCompleted += sEntries.length;
      g.totalDurationSec += Number(s.totalDurationSec || 0);
    }
    return Array.from(byDate.values()).sort((a, b) => b.patrolDate.localeCompare(a.patrolDate));
  }

  async function checkHealth() {
    if (!navigator.onLine) { setOnline(false); return false; }
    setOnline(true);
    const cfg = getCloudConfig();
    $('#home-drive-link').href = cfg.driveSheetUrl;
    $('#records-sheet-link').href = cfg.driveSheetUrl;
    const mode = getStorageMode();
    try {
      if (mode === 'drive') {
        const h = await driveCall('health');
        if (h.serverTimeIso) state.serverOffsetMs = new Date(h.serverTimeIso).getTime() - Date.now();
      } else if (mode === 'supabase') {
        const h = await supaRpc('rpc_patrol_health');
        if (h.serverTimeIso) state.serverOffsetMs = new Date(h.serverTimeIso).getTime() - Date.now();
      }
    } catch {}
    return true;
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

  function applyStatePayload(d) {
    if (d.serverTimeIso) state.serverOffsetMs = new Date(d.serverTimeIso).getTime() - Date.now();
    if (d.officer) state.officer = d.officer;
    state.activeSession = d.session || null;
    state.activeEntries = d.entries || [];
    if (d.checkpoints) state.checkpoints = d.checkpoints;
    state.lastPointRefIso = d.lastPointReferenceIso || (state.activeSession ? state.activeSession.startedAt : null);
    if (state.officer) $('#header-officer-meta').textContent = `${state.officer.officerName} (${state.officer.userId})`;
  }

  async function loadHome() {
    const mode = getStorageMode();
    if (mode === 'drive') {
      applyStatePayload(await driveCall('state'));
    } else if (mode === 'supabase') {
      applyStatePayload(await supaRpc('rpc_patrol_state', { p_token: state.token }));
    } else if (state.officer) {
      $('#header-officer-meta').textContent = `${state.officer.officerName} (${state.officer.userId})`;
    }
    nav('home');
  }

  async function loadPatrol() {
    const mode = getStorageMode();
    if (mode === 'drive') {
      applyStatePayload(await driveCall('state'));
    } else if (mode === 'supabase') {
      applyStatePayload(await supaRpc('rpc_patrol_state', { p_token: state.token }));
    } else {
      const s = localData.sessions.find((x) => x.officerId === state.officer.userId && x.status === 'in_progress') || null;
      const e = s ? localData.entries.filter((x) => x.sessionId === s.id) : [];
      state.activeSession = s; state.activeEntries = e; state.checkpoints = localData.checkpoints;
      state.lastPointRefIso = e.length ? e[e.length - 1].submittedAt : (s ? s.startedAt : null);
    }
    renderPatrol();
    nav('patrol');
  }

  function renderPatrol() {
    const done = new Map(state.activeEntries.map((e) => [e.pointNo, e]));
    $('#patrol-points-progress').textContent = `${state.activeEntries.length} / ${state.checkpoints.length}`;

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
        ${e ? `<span class="pill pill-green">Checked • ${esc(fmtDur(e.pointDurationSec))}</span>` : `<span class="pill pill-gray">Pending</span>`}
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
    const digits = input.value.replace(/\D/g, '');
    if (input.value !== digits) input.value = digits;
    const prev = $('#manual-location-preview');
    if (!digits) { prev.hidden = true; return; }
    const n = normPoint(digits);
    const cp = state.checkpoints.find((c) => c.pointNo === n);
    prev.textContent = cp ? `Point ${cp.pointNo} — ${cp.locationName}` : `Point ${n}`;
    prev.hidden = false;
  }

  async function openEntry(method, rawInput) {
    try {
      const mode = getStorageMode();
      let d;
      if (mode === 'drive') {
        d = await driveCall('open_point', { entryMethod: method, rawInput: String(rawInput) });
      } else if (mode === 'supabase') {
        d = await supaRpc('rpc_patrol_open_point', { p_token: state.token, p_entry_method: method, p_raw_input: String(rawInput) });
      } else {
        let s = localData.sessions.find((x) => x.officerId === state.officer.userId && x.status === 'in_progress');
        const nowIso = new Date().toISOString();
        if (!s) {
          s = { id: `PTR-${fmtDateKey().replace(/-/g, '')}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, patrolDate: fmtDateKey(), officerId: state.officer.userId, officerName: state.officer.officerName, startedAt: nowIso, completedAt: null, totalDurationSec: 0, pointsCompleted: 0, status: 'in_progress' };
          localData.sessions.unshift(s); saveLocalData();
        }
        const n = normPoint(rawInput);
        const cp = localData.checkpoints.find((c) => c.pointNo === n || c.qrCode.toUpperCase() === String(rawInput).toUpperCase());
        const e = localData.entries.filter((x) => x.sessionId === s.id);
        d = { openToken: 'local', session: s, pointNo: cp ? cp.pointNo : n, scanLocation: cp ? cp.locationName : '', entryMethod: method, openedAt: nowIso, officer: state.officer, lastPointReferenceIso: e.length ? e[e.length - 1].submittedAt : s.startedAt };
      }

      state.activeSession = d.session;
      state.lastPointRefIso = d.lastPointReferenceIso;
      state.openedEntry = d;
      clearMedia();

      $('#entry-heading').textContent = `Point ${d.pointNo}`;
      $('#entry-method-badge').textContent = d.entryMethod === 'qr' ? 'QR' : 'Manual';
      $('#entry-datetime').value = fmtDateTime(d.openedAt);
      $('#entry-officer').value = `${d.officer.officerName} (${d.officer.userId})`;

      const loc = $('#entry-location');
      if (d.scanLocation) { loc.value = `Point ${d.pointNo} — ${d.scanLocation}`; loc.readOnly = true; loc.classList.add('locked'); }
      else { loc.value = ''; loc.readOnly = false; loc.classList.remove('locked'); }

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
    $('#entry-media-preview').hidden = true; $('#entry-img-preview').hidden = true; $('#entry-vid-preview').hidden = true;
  }

  function setMedia(file) {
    if (!file) return;
    clearMedia();
    state.mediaFile = file;
    state.mediaPreviewUrl = URL.createObjectURL(file);
    const isVid = file.type.startsWith('video/');
    $('#entry-media-preview').hidden = false;
    $('#entry-img-preview').hidden = isVid; $('#entry-vid-preview').hidden = !isVid;
    if (isVid) $('#entry-vid-preview').src = state.mediaPreviewUrl;
    else $('#entry-img-preview').src = state.mediaPreviewUrl;
    $('#entry-media-filename').textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
  }

  async function loadRecords() {
    const mode = getStorageMode();
    if (mode === 'drive') {
      const d = await driveCall('records');
      state.dateGroups = groupRecords(d.sessions || [], d.entries || []);
      if (d.checkpoints) state.checkpoints = d.checkpoints;
    } else if (mode === 'supabase') {
      const d = await supaRpc('rpc_patrol_records', { p_token: state.token });
      state.dateGroups = groupRecords(d.sessions || [], d.entries || []);
      if (d.checkpoints) state.checkpoints = d.checkpoints;
    } else {
      state.dateGroups = groupRecords(localData.sessions, localData.entries);
    }
    renderRecords($('#records-search').value.trim());
    nav('records');
  }

  function downloadSessionCsv(session) {
    const headers = ['Date', 'Officer', 'Point', 'Location', 'Status', 'Time Taken', 'Checked At', 'Method', 'Remarks', 'Media'];
    const rows = session.entries.map((e) => [
      session.patrolDate, `${session.officerName} (${session.officerId})`, `Point ${e.pointNo}`, e.scanLocation,
      'Completed', fmtDur(e.pointDurationSec), fmtTime(e.submittedAt), e.entryMethod === 'qr' ? 'QR' : 'Manual',
      e.remarks || '', e.mediaDriveUrl || e.mediaLocalUrl || ''
    ]);
    rows.push(['TOTAL', session.officerName, `${session.entries.length} Points`, '', session.status === 'completed' ? 'Completed' : 'Active', fmtDur(session.totalDurationSec), `${fmtTime(session.startedAt)} - ${fmtTime(session.completedAt)}`, '', '', '']);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Patrol_Report_${session.patrolDate}_${session.officerId}.csv`;
    a.click();
  }

  function getThumbUrl(e) {
    if (e.mediaDriveId && e.mediaType !== 'video') {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(e.mediaDriveId)}&sz=w240`;
    }
    if (e.mediaLocalUrl && (e.mediaLocalUrl.startsWith('http') || e.mediaLocalUrl.startsWith('data:')) && e.mediaType !== 'video') {
      return e.mediaLocalUrl;
    }
    return null;
  }

  function renderRecords(filter = '') {
    const q = filter.toLowerCase();
    const groups = state.dateGroups.map((g) => {
      if (!q || g.patrolDate.includes(q) || fmtDateLabel(g.patrolDate).toLowerCase().includes(q)) return g;
      const sessions = g.sessions.filter((s) =>
        s.officerName.toLowerCase().includes(q) || s.officerId.toLowerCase().includes(q) ||
        s.entries.some((e) => `point ${e.pointNo}`.includes(q) || e.scanLocation.toLowerCase().includes(q) || (e.remarks || '').toLowerCase().includes(q))
      );
      return sessions.length ? { ...g, sessions } : null;
    }).filter(Boolean);

    const wrap = $('#records-accordion');
    if (!groups.length) { wrap.innerHTML = `<div class="empty-box">No records found.</div>`; return; }

    const lookup = new Map();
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
            lookup.set(s.id, s);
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
                    <tr><th>Point</th><th>Location</th><th>Status</th><th>Time Taken</th><th>Time</th><th>Remarks</th><th>Media</th></tr>
                  </thead>
                  <tbody>
                    ${s.entries.length ? s.entries.map((e) => {
                      const thumb = getThumbUrl(e);
                      const linkUrl = e.mediaDriveUrl || (e.mediaLocalUrl && e.mediaLocalUrl.startsWith('http') ? e.mediaLocalUrl : null);
                      return `
                      <tr>
                        <td><strong>Point ${esc(e.pointNo)}</strong></td>
                        <td>${esc(e.scanLocation)}</td>
                        <td><span class="pill pill-green">Completed</span></td>
                        <td class="tabular-nums"><strong>${esc(fmtDur(e.pointDurationSec))}</strong></td>
                        <td class="tabular-nums">${esc(fmtTime(e.submittedAt))}</td>
                        <td>${esc(e.remarks || '—')}</td>
                        <td>${thumb ? `<a href="${esc(linkUrl || thumb)}" target="_blank" rel="noopener"><img class="report-thumb" src="${esc(thumb)}" alt="Point ${esc(e.pointNo)}"></a>` : (linkUrl ? `<a class="media-link" href="${esc(linkUrl)}" target="_blank" rel="noopener">${e.mediaType === 'video' ? 'Video ↗' : 'View ↗'}</a>` : '—')}</td>
                      </tr>`;
                    }).join('') : `<tr><td colspan="7">No points checked.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </article>`;
          }).join('')}
        </div>
      </details>
    `).join('');

    wrap.querySelectorAll('.btn-csv').forEach((b) => b.addEventListener('click', () => { const s = lookup.get(b.dataset.sid); if (s) downloadSessionCsv(s); }));
    wrap.querySelectorAll('.btn-print').forEach((b) => b.addEventListener('click', () => window.print()));
  }

  // QR Scanner
  async function startQrScan() {
    const dlg = $('#qr-scanner-dialog'), video = $('#qr-video');
    dlg.showModal(); $('#qr-scanner-status').textContent = 'Starting camera...';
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
    dlg.showModal(); $('#btn-rec-video').hidden = false; $('#btn-stop-video').hidden = true;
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

  function openSetupDialog() {
    const cfg = getCloudConfig();
    $('#setup-drive-api').value = cfg.driveApiUrl;
    $('#setup-supa-key').value = cfg.supabaseAnonKey;
    $('#setup-dialog').showModal();
  }

  function initEvents() {
    window.addEventListener('online', checkHealth);
    window.addEventListener('offline', () => setOnline(false));
    $('#btn-retry-online').addEventListener('click', checkHealth);

    $$('[data-close-dialog]').forEach((b) => b.addEventListener('click', () => document.getElementById(b.dataset.closeDialog)?.close()));
    $('#qr-scanner-dialog').addEventListener('close', () => { stopQrScan(); $('#qr-scanner-dialog').returnValue = ''; });
    $('#camera-dialog').addEventListener('close', () => { stopCamera(); $('#camera-dialog').returnValue = ''; });

    $('#btn-login-setup').addEventListener('click', openSetupDialog);
    $('#btn-open-setup').addEventListener('click', openSetupDialog);
    $('#setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify({
        driveApiUrl: $('#setup-drive-api').value.trim(),
        supabaseAnonKey: $('#setup-supa-key').value.trim()
      }));
      $('#setup-dialog').close();
      await checkHealth();
      toast('Saved', 'ok');
    });

    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('#login-server-error').hidden = true;
      if (!e.currentTarget.checkValidity()) { e.currentTarget.reportValidity(); return; }
      const btn = $('#btn-login-submit'); btn.disabled = true; btn.textContent = '...';
      try {
        const userId = $('#login-userid').value.trim();
        const password = $('#login-password').value;
        const mode = getStorageMode();
        if (mode === 'drive') {
          const d = await driveCall('login', { userId, password });
          state.token = d.token; state.officer = d.officer;
          sessionStorage.setItem('patrol_cloud_token', d.token);
        } else if (mode === 'supabase') {
          const d = await supaRpc('rpc_patrol_login', { p_user_id: userId, p_password: password });
          state.token = d.token; state.officer = d.officer;
          sessionStorage.setItem('patrol_cloud_token', d.token);
        } else {
          const found = localData.officers.find((o) => o.userId.toUpperCase() === userId.toUpperCase() && o.password === password);
          if (!found) throw new Error('Invalid USER ID or PASSWORD');
          state.officer = { userId: found.userId, officerName: found.officerName, role: found.role };
          state.token = 'local';
        }
        $('#login-password').value = '';
        await loadHome();
      } catch (err) {
        $('#login-server-error').textContent = err.message;
        $('#login-server-error').hidden = false;
      } finally { btn.disabled = false; btn.textContent = 'LOGIN'; }
    });

    $('#toggle-password').addEventListener('click', () => {
      const pw = $('#login-password'); const s = pw.type === 'text'; pw.type = s ? 'password' : 'text';
      $('#toggle-password').textContent = s ? 'Show' : 'Hide';
    });

    $$('.demo-row .link-btn[data-uid]').forEach((b) => b.addEventListener('click', () => {
      $('#login-userid').value = b.dataset.uid;
      $('#login-password').value = b.dataset.pw;
    }));

    $('#btn-back').addEventListener('click', () => { if (state.screen === 'entry') { state.openedEntry = null; clearMedia(); loadPatrol(); } else loadHome(); });
    $('#btn-logout').addEventListener('click', async () => {
      if (getStorageMode() === 'supabase' && state.token) { try { await supaRpc('rpc_patrol_logout', { p_token: state.token }); } catch {} }
      state.token = ''; state.officer = null; sessionStorage.removeItem('patrol_cloud_token');
      nav('login');
    });

    $('#nav-patrol').addEventListener('click', loadPatrol);
    $('#nav-records').addEventListener('click', loadRecords);

    $('#btn-open-qr-sheet').addEventListener('click', () => {
      $('#qr-sheet-grid').innerHTML = state.checkpoints.map((c) => `
        <div class="qr-card">
          <img src="${QR_SVGS[c.qrCode] || QR_SVGS['PT-01']}" alt="${esc(c.qrCode)}">
          <strong>Point ${esc(c.pointNo)} (${esc(c.qrCode)})</strong>
          <span>${esc(c.locationName)}</span>
          <a class="btn btn-outline btn-sm" href="${QR_SVGS[c.qrCode] || QR_SVGS['PT-01']}" download="${esc(c.qrCode)}.svg">Download</a>
        </div>`).join('');
      $('#qr-sheet-dialog').showModal();
    });
    $('#btn-print-qrs').addEventListener('click', () => window.print());

    $('#btn-patrol-toggle').addEventListener('click', async () => {
      if (!state.activeSession) {
        try {
          const mode = getStorageMode();
          if (mode === 'drive') {
            applyStatePayload(await driveCall('start'));
          } else if (mode === 'supabase') {
            applyStatePayload(await supaRpc('rpc_patrol_start', { p_token: state.token }));
          } else {
            const s = { id: `PTR-${fmtDateKey().replace(/-/g, '')}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, patrolDate: fmtDateKey(), officerId: state.officer.userId, officerName: state.officer.officerName, startedAt: new Date().toISOString(), completedAt: null, totalDurationSec: 0, pointsCompleted: 0, status: 'in_progress' };
            localData.sessions.unshift(s); saveLocalData();
            state.activeSession = s; state.activeEntries = []; state.lastPointRefIso = s.startedAt;
          }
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
        let totalSec = 1;
        const mode = getStorageMode();
        if (mode === 'drive') {
          const d = await driveCall('complete');
          totalSec = d.session.totalDurationSec;
        } else if (mode === 'supabase') {
          const d = await supaRpc('rpc_patrol_complete', { p_token: state.token });
          totalSec = d.session.totalDurationSec;
        } else {
          const s = localData.sessions.find((x) => x.id === state.activeSession.id);
          if (s) {
            s.completedAt = new Date().toISOString();
            s.totalDurationSec = Math.max(1, Math.round((new Date(s.completedAt).getTime() - new Date(s.startedAt).getTime()) / 1000));
            s.pointsCompleted = localData.entries.filter((x) => x.sessionId === s.id).length;
            s.status = 'completed';
            totalSec = s.totalDurationSec;
            saveLocalData();
          }
        }
        state.activeSession = null; state.activeEntries = []; state.lastPointRefIso = null;
        toast(`Completed • ${fmtDur(totalSec)}`, 'ok');
        await loadRecords();
      } catch (err) { toast(err.message, 'err'); }
    });

    $('#btn-scan-qr').addEventListener('click', startQrScan);
    $('#qr-image-input').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; decodeQrImage(f); });
    $('#qr-dialog-image-input').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; decodeQrImage(f); });
    $('#manual-point-input').addEventListener('input', updateManualPreview);
    $('#manual-entry-form').addEventListener('submit', (e) => {
      e.preventDefault(); updateManualPreview();
      if (!e.currentTarget.checkValidity()) { e.currentTarget.reportValidity(); return; }
      openEntry('manual', $('#manual-point-input').value.trim());
    });

    $('#entry-photo-input').addEventListener('change', (e) => setMedia(e.target.files?.[0]));
    $('#entry-video-input').addEventListener('change', (e) => setMedia(e.target.files?.[0]));
    $('#btn-clear-media').addEventListener('click', clearMedia);
    $('#btn-live-camera').addEventListener('click', openCamera);
    $('#btn-snap-photo').addEventListener('click', () => {
      const v = $('#capture-video'); if (!state.camStream || !v.videoWidth) return;
      const c = $('#capture-canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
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
        const mode = getStorageMode();
        const ptNo = state.openedEntry.pointNo;
        let durSec = 1;

        if (mode === 'drive') {
          const payload = {
            openToken: state.openedEntry.openToken,
            remarks: $('#entry-remarks').value.trim(),
            customLocation: state.openedEntry.scanLocation ? '' : $('#entry-location').value.trim()
          };
          if (state.mediaFile) {
            const media = await prepareMediaForDrive(state.mediaFile);
            payload.mediaBase64 = media.base64;
            payload.mediaMimeType = media.mimeType;
            payload.mediaFilename = media.filename;
          }
          const d = await driveCall('submit_point', payload);
          durSec = d.entry.pointDurationSec;
          applyStatePayload(d.state);
        } else if (mode === 'supabase') {
          let mediaType = null, mediaUrl = null;
          if (state.mediaFile) {
            mediaType = state.mediaFile.type.startsWith('video/') ? 'video' : 'photo';
            try { mediaUrl = await uploadMediaToSupabase(state.mediaFile, ptNo); } catch {}
          }
          const d = await supaRpc('rpc_patrol_submit_point', {
            p_token: state.token,
            p_lock_token: state.openedEntry.openToken,
            p_remarks: $('#entry-remarks').value.trim(),
            p_custom_location: state.openedEntry.scanLocation ? '' : $('#entry-location').value.trim(),
            p_media_type: mediaType,
            p_media_url: mediaUrl,
            p_media_drive_url: null
          });
          durSec = d.entry.pointDurationSec;
          applyStatePayload(d.state);
        } else {
          let mediaType = null, mediaUrl = null;
          if (state.mediaFile) {
            mediaType = state.mediaFile.type.startsWith('video/') ? 'video' : 'photo';
            const prep = await prepareMediaForDrive(state.mediaFile);
            mediaUrl = `data:${prep.mimeType};base64,${prep.base64}`;
          }
          const s = localData.sessions.find((x) => x.id === state.openedEntry.sessionId);
          const prev = localData.entries.filter((x) => x.sessionId === s.id);
          const subIso = new Date().toISOString();
          const prevMs = prev.length ? new Date(prev[prev.length - 1].submittedAt).getTime() : new Date(s.startedAt).getTime();
          durSec = Math.max(1, Math.round((Date.now() - prevMs) / 1000));
          const elapSec = Math.max(1, Math.round((Date.now() - new Date(s.startedAt).getTime()) / 1000));
          localData.entries.push({
            id: `ENT-${Date.now()}`, sessionId: s.id, patrolDate: s.patrolDate,
            officerId: state.officer.userId, officerName: state.officer.officerName,
            pointNo: ptNo, scanLocation: state.openedEntry.scanLocation || $('#entry-location').value.trim(),
            entryMethod: state.openedEntry.entryMethod, openedAt: state.openedEntry.openedAt, submittedAt: subIso,
            pointDurationSec: durSec, inspectionDurationSec: Math.max(1, Math.round((Date.now() - new Date(state.openedEntry.openedAt).getTime()) / 1000)),
            elapsedFromStartSec: elapSec, status: 'completed', remarks: $('#entry-remarks').value.trim(),
            mediaType, mediaLocalUrl: mediaUrl, mediaDriveUrl: null
          });
          s.pointsCompleted = localData.entries.filter((x) => x.sessionId === s.id).length;
          s.totalDurationSec = elapSec;
          saveLocalData();
        }

        state.openedEntry = null; clearMedia();
        await loadPatrol();
        toast(`Point ${ptNo} checked (${fmtDur(durSec)})`, 'ok');
      } catch (err) {
        $('#entry-error').textContent = err.message; $('#entry-error').hidden = false;
      } finally { btn.disabled = false; btn.textContent = 'CHECKED'; }
    });

    $('#records-search').addEventListener('input', (e) => renderRecords(e.target.value));
    $('#btn-records-sync').addEventListener('click', async () => {
      await loadRecords();
      toast('Synced', 'ok');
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
    setInterval(checkHealth, 25000);
    await checkHealth();
    if (state.token && getStorageMode() !== 'local') {
      try { await loadHome(); return; } catch {}
    }
    nav('login');
  }

  init();
})();
