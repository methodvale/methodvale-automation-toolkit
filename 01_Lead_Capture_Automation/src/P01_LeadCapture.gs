/**
 * Methodvale P01 — Lead Capture Automation (v1.2.0)
 * Target Price: $150 USD (provisional commercial target)
 *
 * Built on MVCore shared modules (01–12).
 * Capabilities:
 * - Single-source enquiry capture (signed doPost webhook or structured API call)
 * - Strict input validation (email, phone, required fields, consent, formula shield)
 * - Idempotent duplicate detection & modified-payload conflict detection
 * - LockService serialization around reserve + sheet append (unlocked during email)
 * - Quota-guarded & WAL-protected internal email notifications
 * - Lead status tracking (New -> Contacted -> Qualified -> Proposal -> Won / Lost)
 * - Error logging, retryable recovery queue & admin manual resolution
 */
var P01LeadCapture = (function () {
  var LEADS_TAB = 'Lead Tracker';
  var ERRORS_TAB = 'Error Queue';
  var VALID_STATUSES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'];

  var LEADS_HEADERS = [
    'LeadID', 'TenantID', 'ReceivedAt', 'FullName', 'Email', 'Phone',
    'Company', 'Service', 'Message', 'Source', 'ConsentStatus',
    'Status', 'NotificationStatus', 'Notes'
  ];

  var ERRORS_HEADERS = [
    'ErrorID', 'Timestamp', 'TenantID', 'SubmissionID', 'ErrorCode',
    'Reason', 'Recovered', 'RecoveredAt'
  ];

  function install(wb, clientConfig) {
    var cfg = Object.assign({}, clientConfig || {}, { productCode: 'P01', version: '1.2.0' });
    return MVInstaller.installProduct(wb, cfg, [
      { name: LEADS_TAB, headers: LEADS_HEADERS },
      { name: ERRORS_TAB, headers: ERRORS_HEADERS }
    ], 'p01ScheduledHealthCheck');
  }

  function recordError(wb, cfg, submissionId, code, reason) {
    var sh = wb.getSheetByName(ERRORS_TAB);
    if (!sh) {
      sh = wb.insertSheet(ERRORS_TAB);
      sh.appendRow(ERRORS_HEADERS);
      sh.setFrozenRows(1);
    }
    var errId = 'ERR-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    sh.appendRow([
      errId,
      new Date().toISOString(),
      cfg.tenantId,
      MVValidator.safeCell(submissionId || 'UNKNOWN', 80),
      code,
      MVValidator.safeCell(reason, 300),
      'NO',
      ''
    ]);
    MVAudit.log(cfg, 'WARN', 'P01LeadCapture', code, { submissionId: submissionId, errId: errId }, wb);
    return errId;
  }

  function captureEnquiry(wb, payload, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    var req = MVValidator.requireFields(payload, ['submissionId', 'fullName', 'email', 'message']);
    if (!req.ok) {
      recordError(wb, cfg, payload && payload.submissionId, MVErrors.CODES.VALIDATION_ERROR, 'Missing fields: ' + req.missing.join(', '));
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, missing: req.missing };
    }

    if (typeof payload.submissionId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(payload.submissionId)) {
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid submission ID' };
    }

    if (!MVValidator.isValidEmail(payload.email)) {
      recordError(wb, cfg, payload.submissionId, MVErrors.CODES.VALIDATION_ERROR, 'Invalid email format');
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid email format' };
    }

    var phoneCheck = MVValidator.validatePhone(payload.phone || '');
    if (!phoneCheck.valid) {
      recordError(wb, cfg, payload.submissionId, MVErrors.CODES.VALIDATION_ERROR, phoneCheck.error);
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: phoneCheck.error };
    }

    var consentStatus = MVValidator.parseConsent(payload.consent);
    if (consentStatus !== 'AFFIRMATIVE') {
      recordError(wb, cfg, payload.submissionId, MVErrors.CODES.VALIDATION_ERROR, 'Enquiry consent declined or invalid');
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Enquiry consent required', consentStatus: consentStatus };
    }

    var normalized = {
      submissionId: MVValidator.safeCell(payload.submissionId, 80),
      fullName: MVValidator.safeCell(payload.fullName, 120),
      email: MVValidator.normalizeEmail(payload.email),
      phone: phoneCheck.value,
      company: MVValidator.safeCell(payload.company || '', 120),
      service: MVValidator.safeCell(payload.service || 'General Enquiry', 120),
      message: MVValidator.safeCell(payload.message, 1500),
      source: MVValidator.safeCell(payload.source || 'Website', 60)
    };

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) {
      recordError(wb, cfg, normalized.submissionId, MVErrors.CODES.LOCK_CONTENTION, 'Could not acquire script lock');
      return { ok: false, code: MVErrors.CODES.LOCK_CONTENTION, retryable: true };
    }

    var reservation;
    try {
      reservation = MVDedupe.reserve(wb, cfg, normalized.submissionId, normalized);
      if (reservation.action === 'DUPLICATE' || reservation.action === 'IN_PROGRESS') {
        MVAudit.log(cfg, 'INFO', 'P01LeadCapture', 'DUPLICATE_SUPPRESSED', { submissionId: normalized.submissionId, action: reservation.action }, wb);
        return { ok: true, duplicate: true, action: reservation.action, leadId: normalized.submissionId };
      }
      if (reservation.action === 'CONFLICT' || reservation.action === 'NEEDS_REVIEW') {
        recordError(wb, cfg, normalized.submissionId, MVErrors.CODES.CONFLICT_PAYLOAD, 'Submission ID conflict or stale claim: ' + reservation.action);
        return { ok: false, code: MVErrors.CODES.CONFLICT_PAYLOAD, action: reservation.action };
      }

      var sh = wb.getSheetByName(LEADS_TAB);
      if (!sh) throw MVErrors.create('STORAGE_ERROR', 'Lead Tracker tab missing. Run install() first.');

      sh.appendRow([
        normalized.submissionId,
        cfg.tenantId,
        new Date().toISOString(),
        normalized.fullName,
        normalized.email,
        normalized.phone,
        normalized.company,
        normalized.service,
        normalized.message,
        normalized.source,
        consentStatus,
        'New',
        'PENDING',
        ''
      ]);
      SpreadsheetApp.flush();
    } catch (e) {
      recordError(wb, cfg, normalized.submissionId, MVErrors.CODES.STORAGE_ERROR, String(e));
      return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: String(e) };
    } finally {
      lock.releaseLock();
    }

    // Notify manager OUTSIDE lock to avoid holding lock across MailApp I/O
    var subject = '[' + cfg.clientName + '] New Lead: ' + normalized.fullName;
    var body = [
      'New enquiry captured via Methodvale P01.',
      'Lead ID: ' + normalized.submissionId,
      'Name: ' + normalized.fullName,
      'Company: ' + (normalized.company || 'N/A'),
      'Service: ' + normalized.service,
      'Source: ' + normalized.source,
      'Workbook: ' + wb.getUrl()
    ].join('\n');

    var notifyRes = MVNotify.sendInternal(cfg, normalized.submissionId, subject, body, wb);
    var finalLedgerStatus = notifyRes.ok ? 'COMPLETED' : 'NEEDS_REVIEW';
    MVDedupe.markStatus(wb, cfg, normalized.submissionId, finalLedgerStatus, notifyRes.status, notifyRes.reason || '');

    // Update NotificationStatus cell on Lead Tracker
    var leadSh = wb.getSheetByName(LEADS_TAB);
    var rows = leadSh.getDataRange().getValues();
    for (var r = rows.length - 1; r >= 1; r--) {
      if (String(rows[r][0]) === normalized.submissionId && String(rows[r][1]) === cfg.tenantId) {
        leadSh.getRange(r + 1, 13, 1, 1).setValue(notifyRes.status);
        break;
      }
    }

    return {
      ok: true,
      duplicate: false,
      leadId: normalized.submissionId,
      notificationStatus: notifyRes.status,
      notificationOk: notifyRes.ok
    };
  }

  function handleWebhookPost(wb, e, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    var rawBody = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    var headers = (e && e.headers) || {};
    var sig = headers['X-MV-Signature'] || headers['x-mv-signature'] || (e && e.parameter && e.parameter.sig) || '';
    var ts = headers['X-MV-Timestamp'] || headers['x-mv-timestamp'] || (e && e.parameter && e.parameter.ts) || '';

    var auth = MVAuth.verifyWebhookSignature(rawBody, sig, ts, cfg.webhookSecret, 120);
    if (!auth.ok) {
      MVAudit.log(cfg, 'WARN', 'P01Webhook', 'WEBHOOK_REJECTED', { reason: auth.reason }, wb);
      return { ok: false, status: 401, code: MVErrors.CODES.PERMISSION_DENIED, reason: auth.reason };
    }

    var parsed;
    try {
      parsed = JSON.parse(rawBody);
    } catch (err) {
      return { ok: false, status: 400, code: MVErrors.CODES.VALIDATION_ERROR, reason: 'INVALID_JSON' };
    }
    return captureEnquiry(wb, parsed, cfg);
  }

  function updateLeadStatus(wb, leadId, newStatus, notes, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVAuth.requireAdmin(cfg);
    if (VALID_STATUSES.indexOf(newStatus) === -1) {
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid status: ' + newStatus };
    }
    var sh = wb.getSheetByName(LEADS_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(leadId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        sh.getRange(r + 1, 12, 1, 1).setValue(newStatus);
        if (notes !== undefined) {
          sh.getRange(r + 1, 14, 1, 1).setValue(MVValidator.safeCell(notes, 400));
        }
        MVAudit.log(cfg, 'INFO', 'P01LeadCapture', 'STATUS_UPDATED', { leadId: leadId, newStatus: newStatus }, wb);
        return { ok: true, leadId: leadId, status: newStatus };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Lead not found: ' + leadId };
  }

  function healthCheck(wb, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    return MVHealth.run(wb, cfg, [LEADS_TAB, ERRORS_TAB, MVDedupe.LEDGER_TAB, MVAudit.AUDIT_TAB]);
  }

  return {
    LEADS_TAB: LEADS_TAB,
    ERRORS_TAB: ERRORS_TAB,
    VALID_STATUSES: VALID_STATUSES,
    install: install,
    captureEnquiry: captureEnquiry,
    handleWebhookPost: handleWebhookPost,
    updateLeadStatus: updateLeadStatus,
    healthCheck: healthCheck
  };
})();

function p01ScheduledHealthCheck() {
  var wb = SpreadsheetApp.getActiveSpreadsheet();
  return P01LeadCapture.healthCheck(wb);
}

function doPost(e) {
  var wb = SpreadsheetApp.getActiveSpreadsheet();
  var res = P01LeadCapture.handleWebhookPost(wb, e);
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

if (typeof module !== 'undefined') module.exports = P01LeadCapture;
