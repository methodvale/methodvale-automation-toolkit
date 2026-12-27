/**
 * MVCore Module 03: Error Handler & Backoff Policy
 */
var MVErrors = (function () {
  var CODES = {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    CONFIG_ERROR: 'CONFIG_ERROR',
    QUOTA_EXHAUSTED: 'QUOTA_EXHAUSTED',
    LOCK_CONTENTION: 'LOCK_CONTENTION',
    AMBIGUOUS_SEND: 'AMBIGUOUS_SEND',
    PERMISSION_DENIED: 'PERMISSION_DENIED',
    DUPLICATE_RECORD: 'DUPLICATE_RECORD',
    CONFLICT_PAYLOAD: 'CONFLICT_PAYLOAD',
    STORAGE_ERROR: 'STORAGE_ERROR',
    SUPPRESSED_CONTACT: 'SUPPRESSED_CONTACT',
    APPROVAL_REQUIRED: 'APPROVAL_REQUIRED'
  };

  function create(code, message, meta) {
    var err = new Error('[' + code + '] ' + message);
    err.code = code;
    err.meta = meta || {};
    err.timestamp = new Date().toISOString();
    return err;
  }

  function backoffDelayMs(attempt, baseMs, maxMs) {
    var a = Math.max(1, Number(attempt) || 1);
    var base = baseMs || 15000;
    var cap = maxMs || 900000;
    return Math.min(cap, base * Math.pow(2, a - 1));
  }

  function safeExecute(fn, contextLabel, cfg) {
    try {
      return { ok: true, data: fn() };
    } catch (err) {
      var code = err && err.code ? err.code : CODES.STORAGE_ERROR;
      var msg = err && err.message ? err.message : String(err);
      if (typeof MVAudit !== 'undefined' && cfg) {
        try {
          MVAudit.log(cfg, 'ERROR', contextLabel, code, { message: msg });
        } catch (_) {}
      }
      return { ok: false, code: code, error: msg, meta: err && err.meta ? err.meta : {} };
    }
  }

  return { CODES: CODES, create: create, backoffDelayMs: backoffDelayMs, safeExecute: safeExecute };
})();

if (typeof module !== 'undefined') module.exports = MVErrors;
