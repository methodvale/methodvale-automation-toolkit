/**
 * Methodvale P05 — Lead Follow-Up Management (v1.0.1)
 * Target Price: $200–$400 USD (provisional commercial target)
 *
 * Built on MVCore shared modules (01–12).
 * STRICT COMPLIANCE RULE:
 * - Zero unsolicited automated marketing.
 * - Mandatory opt-out & global suppression list enforcement.
 * - Mandatory manual human approval before any external communication is dispatched.
 */
var P05FollowUp = (function () {
  var QUEUE_TAB = 'Follow-Up Queue';
  var SUPPRESSION_TAB = 'Suppression List';

  var QUEUE_HEADERS = [
    'FollowUpID', 'TenantID', 'LeadID', 'ContactEmail', 'PriorityScore',
    'ScheduledDate', 'DraftSubject', 'DraftBody', 'ApprovalStatus',
    'ApprovedBy', 'SendStatus', 'ResponseStatus', 'CreatedAt'
  ];
  var SUPPRESSION_HEADERS = ['Email', 'TenantID', 'Reason', 'SuppressedAt'];

  function install(wb, clientConfig) {
    var cfg = Object.assign({}, clientConfig || {}, { productCode: 'P05', version: '1.0.1', enableExternalAutoSend: false });
    return MVInstaller.installProduct(wb, cfg, [
      { name: QUEUE_TAB, headers: QUEUE_HEADERS },
      { name: SUPPRESSION_TAB, headers: SUPPRESSION_HEADERS }
    ], null);
  }

  function isSuppressed(wb, cfg, email) {
    var norm = MVValidator.normalizeEmail(email).toLowerCase();
    var sh = wb.getSheetByName(SUPPRESSION_TAB);
    if (!sh) return false;
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][1]) === cfg.tenantId && String(rows[r][0]).toLowerCase() === norm) {
        return true;
      }
    }
    return false;
  }

  function addOptOut(wb, email, reason, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    if ((!MVValidator.isValidEmail(email)||/^[=+@-]/.test(email))) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid email' };
    var norm = MVValidator.normalizeEmail(email).toLowerCase();
    if (!isSuppressed(wb, cfg, norm)) {
      wb.getSheetByName(SUPPRESSION_TAB).appendRow([norm, cfg.tenantId, MVValidator.safeCell(reason || 'OPT_OUT', 200), new Date().toISOString()]);
    }
    // Cancel any pending follow-ups for this contact immediately
    var qSh = wb.getSheetByName(QUEUE_TAB);
    var rows = qSh.getDataRange().getValues();
    var cancelled = 0;
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][1]) === cfg.tenantId && String(rows[r][3]).toLowerCase() === norm && String(rows[r][10]) === 'QUEUED') {
        qSh.getRange(r + 1, 11, 1, 1).setValue('SUPPRESSED');
        cancelled++;
      }
    }
    MVAudit.log(cfg, 'INFO', 'P05FollowUp', 'CONTACT_SUPPRESSED', { cancelled: cancelled }, wb);
    return { ok: true, suppressed: true, cancelledQueuedItems: cancelled };
  }

  function computePriority(item) {
    var score = 50;
    if (item.budgetTier === 'HIGH') score += 30;
    else if (item.budgetTier === 'MEDIUM') score += 15;
    if (item.respondedBefore) score += 20;
    return Math.min(100, score);
  }

  function scheduleFollowUp(wb, item, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var req = MVValidator.requireFields(item, ['followUpId', 'leadId', 'contactEmail', 'scheduledDate', 'draftSubject', 'draftBody']);
    if (!req.ok) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, missing: req.missing };
    if ((!MVValidator.isValidEmail(item.contactEmail)||/^[=+@-]/.test(item.contactEmail))) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid email' };

    if (isSuppressed(wb, cfg, item.contactEmail)) {
      return { ok: false, code: MVErrors.CODES.SUPPRESSED_CONTACT, error: 'Contact is on opt-out suppression list' };
    }

    if(!MVValidator.validId(item.followUpId)||!MVValidator.validId(item.leadId)||!MVValidator.validDate(item.scheduledDate)) return {ok:false,code:'VALIDATION_ERROR'};
    var resv = MVDedupe.reserve(wb, cfg, item.followUpId, { leadId: item.leadId, scheduledDate: item.scheduledDate, draftSubject: item.draftSubject, email:item.contactEmail, body:item.draftBody });
    if (resv.action === 'DUPLICATE') return { ok: true, duplicate: true, followUpId: item.followUpId };
    if (resv.action !== 'PROCEED') return { ok: false, code: MVErrors.CODES.CONFLICT_PAYLOAD };

    var priority = computePriority(item);
    wb.getSheetByName(QUEUE_TAB).appendRow([
      MVValidator.safeCell(item.followUpId, 60),
      cfg.tenantId,
      MVValidator.safeCell(item.leadId, 60),
      MVValidator.normalizeEmail(item.contactEmail),
      priority,
      MVValidator.safeCell(item.scheduledDate, 20),
      MVValidator.safeCell(item.draftSubject, 160),
      MVValidator.safeCell(item.draftBody, 1500),
      'PENDING_APPROVAL',
      '',
      'QUEUED',
      'NO_RESPONSE',
      new Date().toISOString()
    ]);
    MVDedupe.markStatus(wb, cfg, item.followUpId, 'COMPLETED', 'QUEUED', 'Awaiting manual approval');
    return { ok: true, followUpId: item.followUpId, priorityScore: priority, approvalStatus: 'PENDING_APPROVAL' };
  }

  function approveFollowUp(wb, followUpId, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var auth = MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(QUEUE_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(followUpId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        if (isSuppressed(wb, cfg, rows[r][3])) {
          sh.getRange(r + 1, 11, 1, 1).setValue('SUPPRESSED');
          return { ok: false, code: MVErrors.CODES.SUPPRESSED_CONTACT, error: 'Cannot approve suppressed contact' };
        }
        sh.getRange(r + 1, 9, 1, 2).setValues([['APPROVED', auth.actor]]);
        MVAudit.log(cfg, 'INFO', 'P05FollowUp', 'FOLLOWUP_APPROVED', { followUpId: followUpId, approvedBy: auth.actor }, wb);
        return { ok: true, followUpId: followUpId, approvedBy: auth.actor };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Follow-up item not found' };
  }

  function dispatchApprovedFollowUp(wb, followUpId, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(QUEUE_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(followUpId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        if (isSuppressed(wb, cfg, rows[r][3])) {
          sh.getRange(r + 1, 11, 1, 1).setValue('SUPPRESSED');
          return { ok: false, code: MVErrors.CODES.SUPPRESSED_CONTACT, error: 'Contact suppressed before dispatch' };
        }
        if (String(rows[r][8]) !== 'APPROVED' || !rows[r][9] || cfg.allowedAdmins.concat([cfg.managerEmail]).map(function(x){return String(x).toLowerCase();}).indexOf(String(rows[r][9]).toLowerCase())<0) {
          return { ok: false, code: MVErrors.CODES.APPROVAL_REQUIRED, error: 'Manual approval required before external communication' };
        }
        if(String(rows[r][10])!=='QUEUED') return {ok:false,code:'NOT_QUEUED'};
        var sendRes = MVNotify.sendExternalApproved(
          cfg,
          followUpId,
          rows[r][3],
          rows[r][6],
          rows[r][7],
          { approved: true, approvedBy: rows[r][9] },
          wb
        );
        sh.getRange(r + 1, 11, 1, 1).setValue(sendRes.status);
        return { ok: sendRes.ok, followUpId: followUpId, sendStatus: sendRes.status };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Follow-up item not found' };
  }

  function recordResponse(wb, followUpId, responseStatus, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(QUEUE_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(followUpId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        sh.getRange(r + 1, 12, 1, 1).setValue(MVValidator.safeCell(responseStatus, 40));
        return { ok: true, followUpId: followUpId, responseStatus: responseStatus };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Follow-up item not found' };
  }

  return {
    QUEUE_TAB: QUEUE_TAB,
    SUPPRESSION_TAB: SUPPRESSION_TAB,
    install: install,
    isSuppressed: isSuppressed,
    addOptOut: MVAuth.serialized(addOptOut),
    scheduleFollowUp: MVAuth.serialized(scheduleFollowUp),
    approveFollowUp: MVAuth.serialized(approveFollowUp),
    dispatchApprovedFollowUp: MVAuth.serialized(dispatchApprovedFollowUp),
    recordResponse: MVAuth.serialized(recordResponse)
  };
})();

if (typeof module !== 'undefined') module.exports = P05FollowUp;

function installP05() { return P05FollowUp.install(SpreadsheetApp.getActiveSpreadsheet(),MVConfig.load()); }
