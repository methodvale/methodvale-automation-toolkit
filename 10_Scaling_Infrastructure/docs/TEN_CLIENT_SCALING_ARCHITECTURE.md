# Scaling Architecture — Supporting Up to 10 Concurrent Clients

> **Status Disclosure:** Ten-client concurrent capacity is a **design objective**, not a verified operational capability. Methodvale currently has 0 paying customers; real multi-client operational throughput must be validated incrementally as clients #1 through #10 are onboarded.

---

## 1. Single-Codebase, Multi-Client Isolation Model

Instead of maintaining 10 diverging forks, Methodvale maintains **one canonical `MVCore` library (`06_Shared_Engineering/modules/01–11`)** plus **five product entry modules (`P01`–`P05`)**.

When onboarding a new client:
1. Run `node 10_Scaling_Infrastructure/cli/provision-client.mjs` to assemble a fresh, isolated client bundle with:
   - Unique `tenantId` and unique 24-byte random `webhookSecret`.
   - Client-specific `client.config.json` (never shared across clients).
   - Checksummed `release.json` pinned to exact `MVCore` + product versions.
2. Deploy into the **client's own Google account** (client owns their Google Sheet, Apps Script project, Script Properties, triggers, and MailApp quota — zero shared multi-tenant data exposure and zero shared MailApp quota bottlenecks).

## 2. Realistic Installation Effort & Remaining Manual Dependencies

| Task | Automated vs. Manual | Estimated Time (Per Repeat Client) |
| :--- | :--- | ---: |
| Provision isolated bundle & config (`provision-client.mjs`) | Automated (CLI) | 2 min |
| Upload `.xlsx` template to client Drive & convert to Google Sheets | Manual (Google Drive UI) | 5 min |
| Push `.gs` files into client Apps Script (via `clasp` or copy-paste) | Semi-automated (`clasp` requires client OAuth) | 10–15 min |
| Client OAuth consent screen & 4-scope authorization | **Manual (Client must click Allow)** | 5 min |
| Deploy Web App & configure website webhook secret (P01) | Manual (Client Apps Script + Website) | 15–20 min |
| Synthetic canary test + replay dedupe check + handover | Semi-automated | 15–20 min |
| **Total Repeat Installation Effort (P01)** | **Hybrid** | **~55–70 min (1–1.5 hrs)** |

### Key Manual Dependencies That Cannot Be Eliminated Without Paid/Enterprise Infra
1. **Google OAuth Consent:** Each client must authorize their own Apps Script project under their own Google account.
2. **Trigger Ownership:** Time-driven triggers must be created by the client's account so agency access removal does not orphan triggers.
3. **External Website Integration:** Connecting a client's existing website form (WordPress, Webflow, custom backend, Tally) varies per client and requires client credentials or developer collaboration.

## 3. Upgrade, Rollback & Monthly Maintenance Checklist

- **Upgrades:** Run `upgradeClient(clientDir, newVersion)` to snapshot `.rollback/pre-<ver>-<ts>/` before pushing updated `.gs` files to the client's Apps Script project.
- **Rollback:** Run `rollbackClient(clientDir)` and re-push prior `.gs` files; restore Sheet data via `MVBackup.restoreSnapshot()` if schema migration was interrupted.
- **Monthly Maintenance (15–30 min/client):**
  1. Run `MVHealth.run()` and check remaining daily `MailApp` quota vs. reserve floor.
  2. Inspect `Error Queue` and `Audit Log` for `AMBIGUOUS_SEND`, `QUOTA_DEFERRED`, or `CONFLICT_PAYLOAD` rows.
  3. Verify `Idempotency Ledger` row count is well within Google Sheets cell limits (archive rows older than 180 days if > 10,000 rows).
  4. Confirm client-owned triggers are active and zero unauthorized editors exist on the Apps Script project.

## Audited local bundle procedure
The corrected CLI refuses existing tenant folders and non-TEST provisioning. It generates a unique 32-byte signing secret. Use provision-client.mjs into a new private directory. upgradeClient(clientDir,candidateDir) now requires a fully checksummed candidate directory with matching tenant and product and a different version. It installs actual source files, retains the original client configuration/secret, and records a pre-upgrade snapshot; rollbackClient(clientDir) verifies and restores that snapshot and exact file set. Pause writers, retain off-directory backup copies, do not share local config files, and reconcile if the process is interrupted mid-swap. This does not deploy Apps Script, migrate spreadsheets or restore client credentials. Ten local instances do not establish ten-client production throughput.
