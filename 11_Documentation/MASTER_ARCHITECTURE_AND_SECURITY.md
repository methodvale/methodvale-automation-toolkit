# Recovered Work Audit & Master Engineering Architecture

## 1. Recovered Engineering Assets (Verified Before Building)

| Recovered Asset | Source Archive | Reusable Components Preserved | Verified Capabilities | Unresolved Defects / Gaps Addressed in This Release |
| :--- | :--- | :--- | :--- | :--- |
| **Core Automation v1.1.0** (`01_Config.gs`–`05_Engine.gs`, `appsscript.json`) | `Methodvale-Day2-Evidence.zip` | Least-privilege 4-scope manifest, WAL duplicate-send lock, quota reserve floor, exact consent matching, `LockService` coordination | 21/21 mocked Node tests passed (`run_tests_node.js`); live rehearsal restore of 7 ranges verified | Day 2 timer was fixture-bound (4 specific rows only) — removed completely in `P01_LeadCapture.gs` v1.2.0 |
| **Webhook Lab** (`Adapter.gs`, `Projection.gs`, `Quota.gs`, `02_Validators.gs`) | `Methodvale-Webhook-Lab.zip` | Fixed email validator (preserving local-part case, rejecting double dots/CRLF), phone validator (rejecting punctuation-only/overlong phones), HMAC-SHA256 + 120s timestamp window, 60s active claim reservation | 34 checks × 25 fresh SQLite runs (0 duplicate sends across 8-worker concurrency bursts) | Standalone prototype lacked unified multi-product config, backup/restore, and client provisioning CLI — unified into `MVCore` + `10_Scaling_Infrastructure` |
| **Production CRM Baseline** (`bZBzWP2`) | Live Google Sheets CRM | Proven `< 60s` internal SLA (`26.578s` customer ack / `28.821s` internal alert, `0` duplicates, `~79.1%` latency reduction vs. `M1kVEek`) | Internal inbox receipt confirmed | External customer deliverability remains unverified; production Tally/Apps Script preserved untouched |

---

## 2. Security Assessment Summary

- **Zero Shared Multi-Tenant Blast Radius:** Every client deployment runs inside the client's own Google account with isolated Sheet, Apps Script, Script Properties, and unique 24-byte `webhookSecret`.
- **Input & Formula Injection Defense:** All string cells pass through `MVValidator.safeCell()` neutralizing leading `=`, `+`, `-`, `@`, `\t`, and `\r`.
- **Webhook Authenticity:** `MVAuth.verifyWebhookSignature()` enforces constant-time HMAC-SHA256 comparison plus a strict 120-second timestamp skew window.
- **Anti-Spam / Compliance Gate (P05):** `enableExternalAutoSend` defaults to `false`; external communications strictly require an explicit human approval record (`approved: true`, `approvedBy`) and an active suppression-list check. Zero unsolicited automated marketing is permitted.
- **Audit Redaction:** `MVAudit.redact()` automatically strips keys matching `/email|phone|secret|token|password|key/i` before writing diagnostic audit rows.

---

## 3. Known Limitations

1. **Simulated vs. Live Google Workspace Runtime:** All automated tests in `07_Automated_Tests/` execute against `MockGAS.js` (Node.js local/simulated runtime). Real Google Apps Script V8 execution latency, lock contention under Google's scheduler, and external SMTP inbox delivery must be verified per client during controlled canary handover.
2. **Google Platform Quotas:** `MailApp` daily limits (100 consumer Gmail / 1,500 Google Workspace) and Apps Script 30 concurrent execution cap apply per client account.
3. **Google Sheets Scale Ceiling:** Recommended for SMB workloads up to ~10,000–25,000 rows per active workbook; higher-volume clients require migrating storage to Cloudflare D1 / PostgreSQL.
4. **No Native `clasp` OAuth Push in Sandbox:** Provisioning CLI generates complete ready-to-push bundles, but OAuth authorization and Apps Script web app deployment remain manual client-account steps.
