-- Sentinel Patrol — Secure PostgREST RPC & RLS Layer for Public Web Access (GitHub Pages + Supabase)
-- Authoritative server-side timestamps (NOW()) + India local date (Asia/Kolkata) + Zero GPS

-- 1. Support PostgreSQL-native bcrypt password verification alongside Node scrypt
ALTER TABLE patrol_officers ADD COLUMN IF NOT EXISTS pg_password_hash TEXT;

UPDATE patrol_officers
   SET pg_password_hash = extensions.crypt('patrol123', extensions.gen_salt('bf'))
 WHERE user_id IN ('OFF-101', 'OFF-102') AND pg_password_hash IS NULL;

UPDATE patrol_officers
   SET pg_password_hash = extensions.crypt('admin123', extensions.gen_salt('bf'))
 WHERE user_id = 'SUP-01' AND pg_password_hash IS NULL;

-- 2. Server-side session tokens & immutable point-open timestamp locks
CREATE TABLE IF NOT EXISTS patrol_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES patrol_officers(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS patrol_open_locks (
  lock_token TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES patrol_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES patrol_officers(user_id) ON DELETE CASCADE,
  point_no TEXT NOT NULL,
  registered_location TEXT NOT NULL DEFAULT '',
  entry_method TEXT NOT NULL,
  qr_payload TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  patrol_date TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Lock down direct table access via RLS (all browser calls go through SECURITY DEFINER RPCs)
ALTER TABLE patrol_officers ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_point_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE patrol_open_locks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON patrol_officers, patrol_checkpoints, patrol_sessions, patrol_point_entries, patrol_tokens, patrol_open_locks FROM anon, authenticated;

-- 4. Storage bucket for checkpoint photos & videos (public read, image/video upload)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('patrol-media', 'patrol-media', TRUE, 52428800, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/webm', 'video/quicktime'])
ON CONFLICT (id) DO UPDATE SET public = TRUE, file_size_limit = 52428800;

DROP POLICY IF EXISTS "patrol_media_public_read" ON storage.objects;
CREATE POLICY "patrol_media_public_read"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'patrol-media');

DROP POLICY IF EXISTS "patrol_media_anon_upload" ON storage.objects;
CREATE POLICY "patrol_media_anon_upload"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'patrol-media');

-- 5. Helper: Normalize point number (e.g. "1", "01", "PT-01" -> "01")
CREATE OR REPLACE FUNCTION _patrol_norm_point(raw_in TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cleaned TEXT := UPPER(TRIM(COALESCE(raw_in, '')));
  digits TEXT;
  num INT;
BEGIN
  IF cleaned = '' THEN RETURN ''; END IF;
  digits := (regexp_match(cleaned, '^(?:PT-|POINT\s*#?|P)?0*([0-9]+)$'))[1];
  IF digits IS NOT NULL THEN
    num := digits::INT;
    IF num < 10 THEN RETURN '0' || num::TEXT; END IF;
    RETURN num::TEXT;
  END IF;
  RETURN cleaned;
END;
$$;

-- Helper: Validate bearer token & return officer record
CREATE OR REPLACE FUNCTION _patrol_auth_officer(p_token TEXT)
RETURNS patrol_officers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers;
BEGIN
  IF COALESCE(TRIM(p_token), '') = '' THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT o.*
    INTO v_officer
    FROM patrol_tokens t
    JOIN patrol_officers o ON o.user_id = t.user_id
   WHERE t.token = p_token
     AND t.expires_at > NOW()
     AND o.active = TRUE
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN v_officer;
END;
$$;

-- 6. RPC: Health & authoritative server time
CREATE OR REPLACE FUNCTION rpc_patrol_health()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT jsonb_build_object(
    'online', TRUE,
    'onlineOnly', TRUE,
    'gpsEnabled', FALSE,
    'serverTimeIso', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'serverDate', to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
  );
$$;

-- 7. RPC: Login
CREATE OR REPLACE FUNCTION rpc_patrol_login(p_user_id TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers;
  v_token TEXT;
BEGIN
  SELECT *
    INTO v_officer
    FROM patrol_officers
   WHERE UPPER(user_id) = UPPER(TRIM(COALESCE(p_user_id, '')))
     AND active = TRUE
   LIMIT 1;

  IF NOT FOUND OR v_officer.pg_password_hash IS NULL
     OR v_officer.pg_password_hash <> extensions.crypt(COALESCE(p_password, ''), v_officer.pg_password_hash) THEN
    RAISE EXCEPTION 'Invalid USER ID or PASSWORD';
  END IF;

  -- Prune expired tokens
  DELETE FROM patrol_tokens WHERE expires_at < NOW();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO patrol_tokens (token, user_id, expires_at)
  VALUES (v_token, v_officer.user_id, NOW() + INTERVAL '16 hours');

  RETURN jsonb_build_object(
    'token', v_token,
    'officer', jsonb_build_object(
      'userId', v_officer.user_id,
      'officerName', v_officer.officer_name,
      'role', v_officer.role
    ),
    'serverTimeIso', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$$;

-- 8. RPC: Logout
CREATE OR REPLACE FUNCTION rpc_patrol_logout(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM patrol_tokens WHERE token = p_token;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

-- 9. RPC: Current officer + active patrol state + checkpoints
CREATE OR REPLACE FUNCTION rpc_patrol_state(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_session patrol_sessions;
  v_has_session BOOLEAN := FALSE;
  v_entries JSONB := '[]'::JSONB;
  v_checkpoints JSONB := '[]'::JSONB;
  v_last_ref TIMESTAMPTZ;
BEGIN
  SELECT *
    INTO v_session
    FROM patrol_sessions
   WHERE officer_id = v_officer.user_id AND status = 'in_progress'
   ORDER BY started_at DESC
   LIMIT 1;

  v_has_session := FOUND;

  IF v_has_session THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', e.id,
      'sessionId', e.session_id,
      'patrolDate', e.patrol_date,
      'officerId', e.officer_id,
      'officerName', e.officer_name,
      'pointNo', e.point_no,
      'scanLocation', e.scan_location,
      'entryMethod', e.entry_method,
      'openedAt', to_char(e.opened_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'submittedAt', to_char(e.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'pointDurationSec', e.point_duration_sec,
      'inspectionDurationSec', e.inspection_duration_sec,
      'elapsedFromStartSec', e.elapsed_from_start_sec,
      'status', e.status,
      'remarks', e.remarks,
      'mediaType', e.media_type,
      'mediaLocalUrl', e.media_local_url,
      'mediaDriveUrl', e.media_drive_url
    ) ORDER BY e.submitted_at ASC), '[]'::JSONB)
      INTO v_entries
      FROM patrol_point_entries e
     WHERE e.session_id = v_session.id;

    SELECT COALESCE(MAX(submitted_at), v_session.started_at)
      INTO v_last_ref
      FROM patrol_point_entries
     WHERE session_id = v_session.id;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'pointNo', c.point_no,
    'qrCode', c.qr_code,
    'locationName', c.location_name,
    'sortOrder', c.sort_order
  ) ORDER BY c.sort_order ASC, c.point_no ASC), '[]'::JSONB)
    INTO v_checkpoints
    FROM patrol_checkpoints c
   WHERE c.active = TRUE;

  RETURN jsonb_build_object(
    'officer', jsonb_build_object(
      'userId', v_officer.user_id,
      'officerName', v_officer.officer_name,
      'role', v_officer.role
    ),
    'serverTimeIso', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'session', CASE WHEN v_has_session THEN jsonb_build_object(
      'id', v_session.id,
      'patrolDate', v_session.patrol_date,
      'officerId', v_session.officer_id,
      'officerName', v_session.officer_name,
      'startedAt', to_char(v_session.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'completedAt', CASE WHEN v_session.completed_at IS NOT NULL THEN to_char(v_session.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
      'totalDurationSec', v_session.total_duration_sec,
      'pointsCompleted', v_session.points_completed,
      'status', v_session.status
    ) ELSE NULL END,
    'entries', v_entries,
    'checkpoints', v_checkpoints,
    'lastPointReferenceIso', CASE WHEN v_last_ref IS NOT NULL THEN to_char(v_last_ref AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END
  );
END;
$$;

-- 10. RPC: Start Patrol Round (Authoritative NOW())
CREATE OR REPLACE FUNCTION rpc_patrol_start(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_session patrol_sessions;
  v_date TEXT := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
  v_id TEXT;
BEGIN
  SELECT * INTO v_session
    FROM patrol_sessions
   WHERE officer_id = v_officer.user_id AND status = 'in_progress'
   ORDER BY started_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    v_id := 'PTR-' || replace(v_date, '-', '') || '-' || UPPER(encode(extensions.gen_random_bytes(3), 'hex'));
    INSERT INTO patrol_sessions (id, patrol_date, officer_id, officer_name, started_at, total_duration_sec, points_completed, status)
    VALUES (v_id, v_date, v_officer.user_id, v_officer.officer_name, NOW(), 0, 0, 'in_progress')
    RETURNING * INTO v_session;
  END IF;

  RETURN rpc_patrol_state(p_token);
END;
$$;

-- 11. RPC: Open Point Entry (Locks Authoritative Server Timestamp!)
CREATE OR REPLACE FUNCTION rpc_patrol_open_point(p_token TEXT, p_entry_method TEXT, p_raw_input TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_method TEXT := CASE WHEN p_entry_method = 'qr' THEN 'qr' ELSE 'manual' END;
  v_raw TEXT := TRIM(COALESCE(p_raw_input, ''));
  v_session patrol_sessions;
  v_cp patrol_checkpoints;
  v_point_no TEXT;
  v_location TEXT := '';
  v_date TEXT := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
  v_lock_token TEXT;
  v_opened_at TIMESTAMPTZ := NOW();
  v_last_ref TIMESTAMPTZ;
  v_id TEXT;
BEGIN
  IF v_raw = '' THEN
    RAISE EXCEPTION 'Point number or QR is required';
  END IF;

  -- Ensure active session
  SELECT * INTO v_session
    FROM patrol_sessions
   WHERE officer_id = v_officer.user_id AND status = 'in_progress'
   ORDER BY started_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    v_id := 'PTR-' || replace(v_date, '-', '') || '-' || UPPER(encode(extensions.gen_random_bytes(3), 'hex'));
    INSERT INTO patrol_sessions (id, patrol_date, officer_id, officer_name, started_at, total_duration_sec, points_completed, status)
    VALUES (v_id, v_date, v_officer.user_id, v_officer.officer_name, v_opened_at, 0, 0, 'in_progress')
    RETURNING * INTO v_session;
  END IF;

  v_point_no := _patrol_norm_point(v_raw);

  SELECT * INTO v_cp
    FROM patrol_checkpoints
   WHERE active = TRUE AND (UPPER(qr_code) = UPPER(v_raw) OR point_no = v_point_no)
   LIMIT 1;

  IF FOUND THEN
    v_point_no := v_cp.point_no;
    v_location := v_cp.location_name;
  END IF;

  SELECT COALESCE(MAX(submitted_at), v_session.started_at)
    INTO v_last_ref
    FROM patrol_point_entries
   WHERE session_id = v_session.id;

  DELETE FROM patrol_open_locks WHERE expires_at < NOW();

  v_lock_token := encode(extensions.gen_random_bytes(24), 'hex');
  INSERT INTO patrol_open_locks (lock_token, session_id, user_id, point_no, registered_location, entry_method, qr_payload, opened_at, patrol_date, expires_at)
  VALUES (v_lock_token, v_session.id, v_officer.user_id, v_point_no, v_location, v_method, CASE WHEN v_method = 'qr' THEN v_raw ELSE NULL END, v_opened_at, v_session.patrol_date, v_opened_at + INTERVAL '4 hours');

  RETURN jsonb_build_object(
    'openToken', v_lock_token,
    'session', jsonb_build_object(
      'id', v_session.id,
      'patrolDate', v_session.patrol_date,
      'officerId', v_session.officer_id,
      'officerName', v_session.officer_name,
      'startedAt', to_char(v_session.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'status', v_session.status
    ),
    'pointNo', v_point_no,
    'scanLocation', v_location,
    'entryMethod', v_method,
    'openedAt', to_char(v_opened_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'officer', jsonb_build_object(
      'userId', v_officer.user_id,
      'officerName', v_officer.officer_name,
      'role', v_officer.role
    ),
    'lastPointReferenceIso', to_char(v_last_ref AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$$;

-- 12. RPC: Submit Checked Point (Authoritative Durations in PostgreSQL)
CREATE OR REPLACE FUNCTION rpc_patrol_submit_point(
  p_token TEXT,
  p_lock_token TEXT,
  p_remarks TEXT DEFAULT '',
  p_custom_location TEXT DEFAULT '',
  p_media_type TEXT DEFAULT NULL,
  p_media_url TEXT DEFAULT NULL,
  p_media_drive_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_lock patrol_open_locks;
  v_session patrol_sessions;
  v_submitted_at TIMESTAMPTZ := NOW();
  v_prev_ref TIMESTAMPTZ;
  v_point_sec INT;
  v_inspect_sec INT;
  v_elapsed_sec INT;
  v_loc TEXT;
  v_entry_id TEXT;
BEGIN
  SELECT * INTO v_lock
    FROM patrol_open_locks
   WHERE lock_token = p_lock_token
     AND user_id = v_officer.user_id
     AND expires_at > NOW()
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkpoint entry expired. Please re-open the point.';
  END IF;

  SELECT * INTO v_session
    FROM patrol_sessions
   WHERE id = v_lock.session_id AND status = 'in_progress'
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Patrol round is no longer active.';
  END IF;

  v_loc := COALESCE(NULLIF(TRIM(v_lock.registered_location), ''), TRIM(COALESCE(p_custom_location, '')));
  IF v_loc = '' THEN
    RAISE EXCEPTION 'Location is required.';
  END IF;

  SELECT COALESCE(MAX(submitted_at), v_session.started_at)
    INTO v_prev_ref
    FROM patrol_point_entries
   WHERE session_id = v_session.id;

  v_point_sec := GREATEST(1, ROUND(EXTRACT(EPOCH FROM (v_submitted_at - v_prev_ref)))::INT);
  v_inspect_sec := GREATEST(1, ROUND(EXTRACT(EPOCH FROM (v_submitted_at - v_lock.opened_at)))::INT);
  v_elapsed_sec := GREATEST(1, ROUND(EXTRACT(EPOCH FROM (v_submitted_at - v_session.started_at)))::INT);

  v_entry_id := 'ENT-' || replace(v_session.patrol_date, '-', '') || '-' || UPPER(encode(extensions.gen_random_bytes(3), 'hex'));

  INSERT INTO patrol_point_entries (
    id, session_id, patrol_date, officer_id, officer_name, point_no, scan_location,
    entry_method, qr_payload, opened_at, submitted_at,
    point_duration_sec, inspection_duration_sec, elapsed_from_start_sec,
    status, remarks, media_type, media_local_url, media_drive_url
  ) VALUES (
    v_entry_id, v_session.id, v_session.patrol_date, v_officer.user_id, v_officer.officer_name,
    v_lock.point_no, v_loc, v_lock.entry_method, v_lock.qr_payload, v_lock.opened_at, v_submitted_at,
    v_point_sec, v_inspect_sec, v_elapsed_sec,
    'completed', TRIM(COALESCE(p_remarks, '')), NULLIF(TRIM(COALESCE(p_media_type, '')), ''),
    NULLIF(TRIM(COALESCE(p_media_url, '')), ''), NULLIF(TRIM(COALESCE(p_media_drive_url, '')), '')
  );

  UPDATE patrol_sessions
     SET points_completed = (SELECT COUNT(*)::INT FROM patrol_point_entries WHERE session_id = v_session.id),
         total_duration_sec = v_elapsed_sec
   WHERE id = v_session.id;

  DELETE FROM patrol_open_locks WHERE lock_token = p_lock_token;

  RETURN jsonb_build_object(
    'entry', jsonb_build_object(
      'id', v_entry_id,
      'pointNo', v_lock.point_no,
      'scanLocation', v_loc,
      'pointDurationSec', v_point_sec,
      'inspectionDurationSec', v_inspect_sec,
      'elapsedFromStartSec', v_elapsed_sec,
      'submittedAt', to_char(v_submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ),
    'state', rpc_patrol_state(p_token)
  );
END;
$$;

-- 13. RPC: End / Complete Patrol Round
CREATE OR REPLACE FUNCTION rpc_patrol_complete(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_session patrol_sessions;
  v_completed_at TIMESTAMPTZ := NOW();
  v_total_sec INT;
BEGIN
  SELECT * INTO v_session
    FROM patrol_sessions
   WHERE officer_id = v_officer.user_id AND status = 'in_progress'
   ORDER BY started_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active patrol round to end.';
  END IF;

  v_total_sec := GREATEST(1, ROUND(EXTRACT(EPOCH FROM (v_completed_at - v_session.started_at)))::INT);

  UPDATE patrol_sessions
     SET status = 'completed',
         completed_at = v_completed_at,
         total_duration_sec = v_total_sec,
         points_completed = (SELECT COUNT(*)::INT FROM patrol_point_entries WHERE session_id = v_session.id)
   WHERE id = v_session.id
   RETURNING * INTO v_session;

  RETURN jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session.id,
      'patrolDate', v_session.patrol_date,
      'officerId', v_session.officer_id,
      'officerName', v_session.officer_name,
      'startedAt', to_char(v_session.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'completedAt', to_char(v_session.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'totalDurationSec', v_session.total_duration_sec,
      'pointsCompleted', v_session.points_completed,
      'status', v_session.status
    )
  );
END;
$$;

-- 14. RPC: Fetch Patrol Records Grouped by Date (For Patrol Report)
CREATE OR REPLACE FUNCTION rpc_patrol_records(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_officer patrol_officers := _patrol_auth_officer(p_token);
  v_sessions JSONB;
  v_entries JSONB;
  v_checkpoints JSONB;
BEGIN
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'patrolDate', s.patrol_date,
    'officerId', s.officer_id,
    'officerName', s.officer_name,
    'startedAt', to_char(s.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'completedAt', CASE WHEN s.completed_at IS NOT NULL THEN to_char(s.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ELSE NULL END,
    'totalDurationSec', s.total_duration_sec,
    'pointsCompleted', s.points_completed,
    'status', s.status
  ) ORDER BY s.patrol_date DESC, s.started_at DESC), '[]'::JSONB)
    INTO v_sessions
    FROM patrol_sessions s;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'sessionId', e.session_id,
    'patrolDate', e.patrol_date,
    'officerId', e.officer_id,
    'officerName', e.officer_name,
    'pointNo', e.point_no,
    'scanLocation', e.scan_location,
    'entryMethod', e.entry_method,
    'openedAt', to_char(e.opened_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'submittedAt', to_char(e.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'pointDurationSec', e.point_duration_sec,
    'inspectionDurationSec', e.inspection_duration_sec,
    'elapsedFromStartSec', e.elapsed_from_start_sec,
    'status', e.status,
    'remarks', e.remarks,
    'mediaType', e.media_type,
    'mediaLocalUrl', e.media_local_url,
    'mediaDriveUrl', e.media_drive_url
  ) ORDER BY e.submitted_at ASC), '[]'::JSONB)
    INTO v_entries
    FROM patrol_point_entries e;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'pointNo', c.point_no,
    'qrCode', c.qr_code,
    'locationName', c.location_name
  ) ORDER BY c.sort_order ASC, c.point_no ASC), '[]'::JSONB)
    INTO v_checkpoints
    FROM patrol_checkpoints c WHERE c.active = TRUE;

  RETURN jsonb_build_object(
    'sessions', v_sessions,
    'entries', v_entries,
    'checkpoints', v_checkpoints,
    'serverTimeIso', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$$;

-- 15. Grant execute to PostgREST roles & reload schema cache
GRANT EXECUTE ON FUNCTION rpc_patrol_health() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_state(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_start(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_open_point(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_submit_point(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_complete(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_patrol_records(TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
