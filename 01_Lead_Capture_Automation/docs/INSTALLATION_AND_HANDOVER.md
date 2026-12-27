# P01 — Lead Capture Automation: Installation & Handover Guide

**Product Version:** `1.2.0`  
**Target Commercial Price:** `$150 USD` (provisional target)  
**Ownership Model:** 100% Client-Owned (Google Sheet, Apps Script project, Script Properties, triggers, and webhook secret live inside the client's Google Workspace account).

---

## 1. Prerequisites
- Client Google account (Google Workspace recommended: 1,500 daily recipients vs. 100 on consumer Gmail).
- Existing website form or webhook relay capable of issuing an HMAC-SHA256 signed `POST` request (`X-MV-Signature` + `X-MV-Timestamp`) or writing structured rows to Google Sheets.
- Designated internal manager email address (`managerEmail`).

## 2. Step-by-Step Client-Owned Installation (Estimated: 45–60 minutes)
1. **Import Template:** Upload `templates/P01_Lead_Capture_Template.xlsx` to the client's Google Drive and convert to Google Sheets.
2. **Attach Apps Script:** Open **Extensions → Apps Script**.
3. **Copy Shared Modules:** Add `06_Shared_Engineering/modules/01_ConfigManager.gs` through `11_HealthCheck.gs` as script files.
4. **Copy Product Code:** Add `01_Lead_Capture_Automation/src/P01_LeadCapture.gs` and replace `appsscript.json` with `src/appsscript.json`.
5. **Configure Script Properties:** In **Project Settings → Script Properties**, add `MV_CLIENT_CONFIG` using `config/client.config.example.json` (set `environment: "STAGING"` first and generate a 32-byte random `webhookSecret`).
6. **Run Installer:** Execute `P01LeadCapture.install(SpreadsheetApp.getActiveSpreadsheet())` once and authorize the 4 least-privilege OAuth scopes.
7. **Deploy Web App (if using webhook):** Click **Deploy → New deployment → Web app**, execute as **Me (Client Owner)**, access **Anyone** (protected strictly by HMAC-SHA256 signature + 120s timestamp window).
8. **Run Preflight Health Check:** Execute `p01ScheduledHealthCheck()` and confirm `healthy: true`.
9. **Controlled Canary Test:** Submit 1 synthetic enquiry, verify row creation in `Lead Tracker`, verify `Idempotency Ledger` entry, replay the exact same `submissionId` to confirm duplicate suppression, and verify internal alert receipt.
10. **Promote & Hand Over:** Switch `environment` to `"PROD"`, rotate `webhookSecret`, remove agency editor access, and have the client verify ownership of the trigger and workbook.

## 3. Rollback Procedure
- To pause inbound capture immediately: **Deploy → Manage deployments → Archive** the Web App deployment.
- To restore workbook values: run `MVBackup.restoreSnapshot(wb, cfg, lastVerifiedSnapshot)`.
- Existing form provider fallback remains untouched.
