# Authentication and authorization (QA1)

This is a client-owned Google Apps Script toolkit, not a standalone multi-tenant SaaS login. There are no user passwords, JWTs, custom OAuth refresh-token endpoints or application session cookies in this baseline. The GitHub connector authenticates separately from the application; repository write access was verified, but connector token internals are not visible.

## Actors and request flow
1. Client admin creates an isolated Sheet and bound Apps Script project, reviews Google consent for scopes in `01_Lead_Capture_Automation/src/appsscript.json` (Sheets, send mail, manage triggers, userinfo email). Google manages the platform authorization. Initial creation/consent is a trusted install operation, not a public login.
2. `MVInstaller.installProduct` validates schema, binds `workbookId`, saves config via `MVConfig.save` to Script Properties under `MV_CLIENT_CONFIG`, and creates the P01 health trigger. A reinstall requires the prior admin and cannot rebind tenant, workbook or product.
3. A trusted server relay (not supplied by this master) validates/rate-limits the form and signs timestamp + "." + exact payload using Base64 HMAC-SHA256. The preferred transport is a JSON envelope containing payload string, ts and sig; custom headers and query parameters are also parsed by the current code. Do not use query-string secrets or publish a signing key.
4. `doPost(e)` opens the configured workbook; `P01LeadCapture.handleWebhookPost` checks workbook binding and body size, extracts envelope/signature, then calls `MVAuth.verifyWebhookSignature`. Missing/placeholder/short secret, missing/invalid signature/time or time skew over 120 seconds fail. Equal-length signature comparison accumulates XOR differences. Authentication precedes processing the signed payload.
5. After JSON parse, require trusted relay spamChecked=true and empty honeypot, explicit consent, valid ID and fields. `captureEnquiry` checks bound workbook, obtains script lock and deduplicates by submission ID; stores validated data and audit/ledger entries; notification manager handles quota and WAL. Duplicate/retry behavior is not a cryptographic nonce cache. Responses are JSON; the status field is application-level, not a guaranteed HTTP status.
6. Admin operations call `MVAuth.requireAdmin`: compare normalized `Session.getActiveUser().getEmail()` with configured allowedAdmins or manager. Missing identity fails closed. `MVConfig.assertWorkbook`, `MVAuth.assertTenantIsolation` and product checks limit cross-tenant operations. Script editors are trusted and can edit code/config; internal function calls are not a separate remote authentication boundary.

## Credentials and tokens
- Each local provisioned TEST bundle obtains a 32-byte cryptographically random signing key (64 hex characters). `provision-client.mjs` sets output dir mode 0700 and config file mode 0600 on supporting systems; do not commit generated client.config.json or backups. No keys in browser demos.
- The relay and the corresponding client's Script Properties hold the same unique secret. No automatic rotation: coordinate key replacement, disable ingress, reconcile in-flight requests and retest before reopening. Rotate immediately if compromised.
- Google manages OAuth credentials and tokens; no custom Google token storage/refresh code is implemented. Full Sheets scope permits openById; use a dedicated client account/project and least file access; verify actual grant and trigger owner in native runtime.
- Notification WAL stores per-tenant correlation state in Script Properties before sending. TEST/STAGING simulation only; internal real sends require PROD plus explicit opt-in. P05 external dispatch is simulation only.
- Audit redacts sensitive property names and email-like strings. It is not a universal PII scrubber; restrict access, avoid logging raw payloads, and review error retention.

## Security review gaps / release blockers
- Native V8 deployment identity (including blank Session identity), OAuth consent and real concurrent request behavior untested in this run.
- Public relay implementation, distributed rate limits and bot proof, key rotation/expiry operations, and native endpoint acceptance remain external gates. 120-second skew is not complete replay prevention.
- Private workbook binding does not isolate against malicious trusted editors; use separate projects/workbooks, accounts as appropriate, and limited sharing. Apps Script Script Properties are not a dedicated encrypted vault with independent editor protection.
- Installer initial configuration is a trusted manual action; never expose installer or administrative helpers as public endpoints. Internal capture is directly callable by trusted script code.
- No live mail or customer data used; actual quota, recipient and timing not proven. Local source rollback is not transactional cloud recovery.
- V2 is not approved as baseline because prior audit identified regression in workbook binding, rollback, formula recovery and metadata-only update. Reconcile those before adopting V2 fleet/ops.
