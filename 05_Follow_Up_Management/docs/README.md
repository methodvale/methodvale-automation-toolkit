# P05 — Lead Follow-Up Management

**Provisional Target Price:** $200-$400 USD
**Source Module:** `src/P05_FollowUpManagement.gs` (built on `06_Shared_Engineering/modules/01–11`)
**Workbook Template:** `templates/` (Google Sheets / Excel `.xlsx`)

## Installation Steps
1. Import the `.xlsx` workbook template into the client's Google Drive and convert to Google Sheets.
2. Open **Extensions → Apps Script**, add shared modules `01_ConfigManager.gs`–`11_HealthCheck.gs` and `src/P05_FollowUpManagement.gs`.
3. Save `MV_CLIENT_CONFIG` in Script Properties using `config/client.config.example.json` (start in `TEST` mode).
4. Execute `installP05()` and verify via `MVHealth.run(...)`.

## Independent audit restrictions
Local candidate only. No automatic trigger is installed for P02–P05; use approved manual functions in a private TEST workbook. Do not sell scheduled reminders/reports or live external dispatch until implemented and independently verified. One product, one tenant, one project/workbook.
