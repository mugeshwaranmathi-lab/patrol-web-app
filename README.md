# Sentinel Patrol Web App

Online-only security patrol web application (zero GPS):
- **Login**: Officer `USER ID` & `PASSWORD`
- **Home**: `Patrol` & `Records`
- **Patrol**: Single `START PATROL` / `END PATROL` toggle button, `SCAN QR` + `MANUAL ENTRY (NO ONLY)`, locked server `Date & Time`, auto `Officer Name`, `Location`, `Photo / Video`, `Remarks`, `Checked` points list
- **Records**: Click any date for a structured **Patrol Report** (`Point`, `Location`, `Status`, `Time Taken`, `Time`, `Remarks`, `Media`) with `CSV` & `Print`
- **Cloud Storage**: Supabase PostgreSQL (`supabase/schema.sql`, `supabase/rpc.sql`) + Google Drive (`google-apps-script/DriveSync.gs`)
