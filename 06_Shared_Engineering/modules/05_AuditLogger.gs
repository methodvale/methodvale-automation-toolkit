/**
 * MVCore Module 05: Structured Audit Logger (with PII Redaction)
 */
var MVAudit = (function () {
  var AUDIT_TAB = 'Audit Log';
  var AUDIT_HEADERS = ['Timestamp', 'TenantID', 'Env', 'Level', 'Component', 'EventCode', 'DetailsJSON'];
  var fallbackBuffer = [];

  function redact(obj) {
    if (!obj || typeof obj !== 'object') return {};
    var out = {};
    var sensitive = /email|phone|secret|token|password|key/i;
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      out[k] = sensitive.test(k) ? '[REDACTED]' : (obj[k] && typeof obj[k] === 'object' ? redact(obj[k]) : typeof obj[k] === 'string' ? obj[k].replace(/[^\s@]+@[^\s@]+/g,'[address]') : obj[k]);
    }
    return out;
  }

  function ensureAuditSheet(wb) {
    var sh = wb.getSheetByName(AUDIT_TAB);
    if (!sh) {
      sh = wb.insertSheet(AUDIT_TAB);
      sh.appendRow(AUDIT_HEADERS);
      sh.setFrozenRows(1);
    }
    return sh;
  }

  function log(cfg, level, component, eventCode, details, wbOverride) {
    var entry = [
      new Date().toISOString(),
      cfg && cfg.tenantId ? cfg.tenantId : 'unknown',
      cfg && cfg.environment ? cfg.environment : 'TEST',
      level || 'INFO',
      component || 'MVCore',
      eventCode || 'EVENT',
      MVValidator.safeCell(JSON.stringify(redact(details || {})), 800)
    ];
    try {
      var wb = wbOverride || (typeof SpreadsheetApp !== 'undefined' ? SpreadsheetApp.getActiveSpreadsheet() : null);
      if (wb) {
        var sh = ensureAuditSheet(wb);
        sh.appendRow(entry);
        return true;
      }
    } catch (e) {
      fallbackBuffer.push({ entry: entry, error: 'AUDIT_WRITE_FAILED' });
      console.error('AUDIT_WRITE_FAILED', eventCode);
      if (fallbackBuffer.length > 200) fallbackBuffer.shift();
      return false;
    }
    fallbackBuffer.push({ entry: entry, error: 'NO_WORKBOOK' });
    return false;
  }

  function getFallbackBuffer() { return fallbackBuffer.slice(); }
  function clearFallbackBuffer() { fallbackBuffer = []; }

  return {
    AUDIT_TAB: AUDIT_TAB,
    AUDIT_HEADERS: AUDIT_HEADERS,
    ensureAuditSheet: ensureAuditSheet,
    redact: redact,
    log: log,
    getFallbackBuffer: getFallbackBuffer,
    clearFallbackBuffer: clearFallbackBuffer
  };
})();

if (typeof module !== 'undefined') module.exports = MVAudit;
