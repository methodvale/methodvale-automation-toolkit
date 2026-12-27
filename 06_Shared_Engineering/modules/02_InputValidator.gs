/**
 * MVCore Module 02: Input Validator & Spreadsheet Sanitizer
 * Incorporates all fixes from Methodvale Webhook-Lab review:
 * - Strict single-recipient email validation preserving local-part case
 * - Rejects consecutive dots, leading/trailing dots, CRLF, multi-recipient delimiters
 * - Rejects punctuation-only and overlong phone strings
 * - Neutralizes spreadsheet formula injection (=, +, -, @, \t, \r)
 * - Exact affirmative/negative consent matching (zero substring matching)
 */
var MVValidator = (function () {
  var FORMULA_PREFIX = /^\s*[=+\-@]|^[\t\r]/;
  var AFFIRMATIVE_CONSENT = ['yes', 'i agree', 'true', 'agreed', '1'];
  var NEGATIVE_CONSENT = ['no', 'i disagree', 'false', 'declined', '0', ''];

  function sanitizeText(val, maxLen) {
    if (val === null || val === undefined) return '';
    if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') {
      return '';
    }
    var s = String(val).replace(/[\r\n\u0000]+/g, ' ').trim();
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s;
  }

  function neutralizeFormula(val) {
    var s = val === null || val === undefined ? '' : String(val);
    if (FORMULA_PREFIX.test(s)) {
      return "'" + s;
    }
    return s;
  }

  function safeCell(val, maxLen) {
    return neutralizeFormula(sanitizeText(val, maxLen || 1000));
  }

  function isValidEmail(email) {
    if (typeof email !== 'string') return false;
    var trimmed = email.trim();
    if (!trimmed || trimmed.length > 254) return false;
    if (/[\r\n,;<>]/.test(email)) return false;
    var parts = trimmed.split('@');
    if (parts.length !== 2) return false;
    var local = parts[0];
    var domain = parts[1];
    if (!local || local.length > 64 || !domain || domain.length > 253) return false;
    if (local.startsWith('.') || local.endsWith('.') || local.indexOf('..') !== -1) return false;
    if (domain.startsWith('.') || domain.endsWith('.') || domain.indexOf('..') !== -1) return false;
    if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
    if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(domain)) return false;
    var tld = domain.split('.').pop();
    if (domain.split('.').some(function(x){return x.length>63 || x.startsWith('-') || x.endsWith('-');})) return false;
    if (!tld || !/^[a-z]{2,}$/i.test(tld)) return false;
    return true;
  }

  function normalizeEmail(email) {
    if (!isValidEmail(email)) return '';
    var parts = email.trim().split('@');
    return parts[0] + '@' + parts[1].toLowerCase();
  }

  function validatePhone(phone) {
    if (phone === null || phone === undefined || phone === '') return { valid: true, value: '' };
    if (typeof phone !== 'string') return { valid: false, value: '', error: 'Phone must be a string' };
    var trimmed = phone.trim();
    if (trimmed.length > 25) return { valid: false, value: '', error: 'Phone exceeds max length' };
    var digits = trimmed.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return { valid: false, value: '', error: 'Phone must contain 7 to 15 digits' };
    }
    if (!/^\+?[\d ().-]+$/.test(trimmed)) {
      return { valid: false, value: '', error: 'Phone contains invalid characters' };
    }
    return { valid: true, value: neutralizeFormula(trimmed) };
  }

  function parseConsent(raw) {
    if (typeof raw === 'boolean') return raw ? 'AFFIRMATIVE' : 'NEGATIVE';
    if (typeof raw !== 'string') return 'INVALID';
    var norm = raw.trim().toLowerCase();
    if (AFFIRMATIVE_CONSENT.indexOf(norm) !== -1) return 'AFFIRMATIVE';
    if (NEGATIVE_CONSENT.indexOf(norm) !== -1) return 'NEGATIVE';
    return 'INVALID';
  }

  function requireFields(payload, requiredKeys) {
    var missing = [];
    if (!payload || typeof payload !== 'object') {
      return { ok: false, missing: requiredKeys.slice() };
    }
    for (var i = 0; i < requiredKeys.length; i++) {
      var k = requiredKeys[i];
      var v = payload[k];
      if (typeof v !== 'string' || !v.trim()) {
        missing.push(k);
      }
    }
    return { ok: missing.length === 0, missing: missing };
  }

  function validId(v) { return typeof v==='string' && /^[A-Za-z0-9_][A-Za-z0-9_-]{0,79}$/.test(v); }
  function validDate(v) { return typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v; }
  return { validId:validId, validDate:validDate,
    sanitizeText: sanitizeText,
    neutralizeFormula: neutralizeFormula,
    safeCell: safeCell,
    isValidEmail: isValidEmail,
    normalizeEmail: normalizeEmail,
    validatePhone: validatePhone,
    parseConsent: parseConsent,
    requireFields: requireFields
  };
})();

if (typeof module !== 'undefined') module.exports = MVValidator;
