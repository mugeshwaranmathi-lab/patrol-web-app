-- Sentinel Patrol Web App — Supabase PostgreSQL Schema
-- Zero GPS / Geolocation fields — Time & Checkpoint Logging Only

CREATE TABLE IF NOT EXISTS patrol_officers (
  user_id TEXT PRIMARY KEY,
  officer_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'officer',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patrol_checkpoints (
  point_no TEXT PRIMARY KEY,
  qr_code TEXT NOT NULL UNIQUE,
  location_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patrol_sessions (
  id TEXT PRIMARY KEY,
  patrol_date TEXT NOT NULL,
  officer_id TEXT NOT NULL REFERENCES patrol_officers(user_id),
  officer_name TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  total_duration_sec INTEGER NOT NULL DEFAULT 0,
  points_completed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'in_progress',
  drive_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patrol_sessions_date ON patrol_sessions(patrol_date DESC, started_at DESC);

CREATE TABLE IF NOT EXISTS patrol_point_entries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES patrol_sessions(id) ON DELETE CASCADE,
  patrol_date TEXT NOT NULL,
  officer_id TEXT NOT NULL REFERENCES patrol_officers(user_id),
  officer_name TEXT NOT NULL,
  point_no TEXT NOT NULL,
  scan_location TEXT NOT NULL,
  entry_method TEXT NOT NULL,
  qr_payload TEXT,
  opened_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL,
  point_duration_sec INTEGER NOT NULL DEFAULT 0,
  inspection_duration_sec INTEGER NOT NULL DEFAULT 0,
  elapsed_from_start_sec INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  remarks TEXT NOT NULL DEFAULT '',
  media_type TEXT,
  media_filename TEXT,
  media_local_url TEXT,
  media_drive_id TEXT,
  media_drive_url TEXT,
  drive_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patrol_entries_session ON patrol_point_entries(session_id, submitted_at ASC);
CREATE INDEX IF NOT EXISTS idx_patrol_entries_date ON patrol_point_entries(patrol_date DESC, submitted_at DESC);
