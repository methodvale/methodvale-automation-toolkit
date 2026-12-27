/**
 * MVCore Module 06: Quota-Guarded & WAL-Protected Notification Manager
 * - Enforces MailApp daily quota reserve floor before any send
 * - Writes Write-Ahead Log (WAL) in ScriptProperties BEFORE MailApp.sendEmail
 * - Blocks automatic re-send on ambiguous post-send failures
 * - Enforces manual approval gate for external communications (zero unsolicited marketing)
 */
var MVNotify = (function () {
  function walKey(tenantId, correlationId) {
    return 'MV_WAL_' + tenantId + '_' + correlationId;
  }

  function checkQuota(cfg) {
    if (typeof MailApp === 'undefined') return { ok: false, remaining: 0 };
    var rem = MailApp.getRemainingDailyQuota();
    var floor = cfg.quotaReserveFloor !== undefined ? cfg.quotaReserveFloor : 15;
    return { ok: rem > floor, remaining: rem, floor: floor };
  }

  function sendInternal(cfg, correlationId, subject, body, wb) {
    if (!cfg.managerEmail || !MVValidator.isValidEmail(cfg.managerEmail)) {
      return { ok: false, status: 'CONFIG_ERROR', reason: 'Missing or invalid managerEmail' };
    }
    var props = typeof PropertiesService !== 'undefined' ? PropertiesService.getScriptProperties() : null;
    var key = walKey(cfg.tenantId, correlationId);
    if (props && props.getProperty(key)) {
      return { ok: false, status: 'WAL_LOCKED', reason: 'Existing WAL prevents automatic duplicate send' };
    }

    var q = checkQuota(cfg);
    if (!q.ok) {
      MVAudit.log(cfg, 'WARN', 'MVNotify', 'QUOTA_DEFERRED', { remaining: q.remaining, floor: q.floor }, wb);
      return { ok: false, status: 'DEFERRED_QUOTA', remaining: q.remaining };
    }

    if (cfg.environment === 'TEST') {
      if (props) props.setProperty(key, JSON.stringify({ state: 'SIMULATED_SENT', ts: new Date().toISOString() }));
      MVAudit.log(cfg, 'INFO', 'MVNotify', 'SIMULATED_INTERNAL_SENT', { correlationId: correlationId }, wb);
      return { ok: true, status: 'SIMULATED_SENT' };
    }

    if (props) {
      props.setProperty(key, JSON.stringify({ state: 'IN_FLIGHT', ts: new Date().toISOString() }));
    }
    try {
      MailApp.sendEmail({
        to: cfg.managerEmail,
        subject: MVValidator.sanitizeText(subject, 160),
        body: String(body || '')
      });
      if (props) {
        props.setProperty(key, JSON.stringify({ state: 'CONFIRMED_SENT', ts: new Date().toISOString() }));
      }
      MVAudit.log(cfg, 'INFO', 'MVNotify', 'INTERNAL_SENT', { correlationId: correlationId }, wb);
      return { ok: true, status: 'SENT' };
    } catch (e) {
      if (props) {
        props.setProperty(key, JSON.stringify({ state: 'AMBIGUOUS_ERROR', ts: new Date().toISOString(), err: String(e) }));
      }
      MVAudit.log(cfg, 'ERROR', 'MVNotify', 'AMBIGUOUS_SEND', { correlationId: correlationId, error: String(e) }, wb);
      return { ok: false, status: 'AMBIGUOUS_SEND', error: String(e) };
    }
  }

  function sendExternalApproved(cfg, correlationId, recipientEmail, subject, body, approvalRecord, wb) {
    if (!approvalRecord || approvalRecord.approved !== true || !approvalRecord.approvedBy) {
      return { ok: false, status: 'APPROVAL_REQUIRED', reason: 'Manual approval record with approvedBy is mandatory before external send.' };
    }
    if (!MVValidator.isValidEmail(recipientEmail)) {
      return { ok: false, status: 'VALIDATION_ERROR', reason: 'Invalid recipientEmail.' };
    }
    var props = typeof PropertiesService !== 'undefined' ? PropertiesService.getScriptProperties() : null;
    var key = walKey(cfg.tenantId, 'EXT_' + correlationId);
    if (props && props.getProperty(key)) {
      return { ok: false, status: 'WAL_LOCKED', reason: 'Duplicate external send blocked by WAL.' };
    }
    var q = checkQuota(cfg);
    if (!q.ok) {
      return { ok: false, status: 'DEFERRED_QUOTA', remaining: q.remaining };
    }
    if (cfg.environment !== 'PROD' || !cfg.enableExternalAutoSend) {
      if (props) props.setProperty(key, JSON.stringify({ state: 'DRAFT_APPROVED_SIMULATED', approvedBy: approvalRecord.approvedBy, ts: new Date().toISOString() }));
      MVAudit.log(cfg, 'INFO', 'MVNotify', 'EXTERNAL_APPROVED_SIMULATED', { correlationId: correlationId, approvedBy: approvalRecord.approvedBy }, wb);
      return { ok: true, status: 'SIMULATED_APPROVED_SENT' };
    }
    if (props) props.setProperty(key, JSON.stringify({ state: 'IN_FLIGHT', ts: new Date().toISOString() }));
    try {
      MailApp.sendEmail({
        to: MVValidator.normalizeEmail(recipientEmail),
        subject: MVValidator.sanitizeText(subject, 160),
        body: String(body || '')
      });
      if (props) props.setProperty(key, JSON.stringify({ state: 'CONFIRMED_SENT', approvedBy: approvalRecord.approvedBy, ts: new Date().toISOString() }));
      return { ok: true, status: 'SENT' };
    } catch (e) {
      if (props) props.setProperty(key, JSON.stringify({ state: 'AMBIGUOUS_ERROR', ts: new Date().toISOString() }));
      return { ok: false, status: 'AMBIGUOUS_SEND', error: String(e) };
    }
  }

  return {
    walKey: walKey,
    checkQuota: checkQuota,
    sendInternal: sendInternal,
    sendExternalApproved: sendExternalApproved
  };
})();

if (typeof module !== 'undefined') module.exports = MVNotify;
