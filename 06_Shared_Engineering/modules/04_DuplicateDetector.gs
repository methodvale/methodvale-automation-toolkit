/**
 * MVCore Module 04: Duplicate Detector & Idempotency Ledger
 * Implements:
 * - Stable submission/record ID lookup in `Idempotency Ledger`
 * - SHA-256 content hash comparison (exact replay vs. modified-payload conflict)
 * - 60-second active claim reservation window to guard concurrent bursts
 */
var MVDedupe = (function () {
  var LEDGER_TAB = 'Idempotency Ledger';
  var LEDGER_HEADERS = [
    'TenantID', 'RecordID', 'ContentHash', 'Status', 'ClaimedAt',
    'CompletedAt', 'NotificationStatus', 'AttemptCount', 'Notes'
  ];

  function sha256Hex(str) {
    if (typeof Utilities !== 'undefined') {
      var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8);
      return bytes.map(function (b) {
        var v = b < 0 ? b + 256 : b;
        return (v < 16 ? '0' : '') + v.toString(16);
      }).join('');
    }
    return String(str).length + ':' + String(str).slice(0, 32);
  }

  function hashPayload(obj) {
    var keys = Object.keys(obj || {}).sort();
    var normalized = {};
    for (var i = 0; i < keys.length; i++) normalized[keys[i]] = obj[keys[i]];
    return sha256Hex(JSON.stringify(normalized));
  }

  function ensureLedger(wb) {
    var sh = wb.getSheetByName(LEDGER_TAB);
    if (!sh) {
      sh = wb.insertSheet(LEDGER_TAB);
      sh.appendRow(LEDGER_HEADERS);
      sh.setFrozenRows(1);
    }
    return sh;
  }

  function findRow(sh, tenantId, recordId) {
    var data = sh.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      if (String(data[r][0]) === String(tenantId) && String(data[r][1]) === String(recordId)) {
        return { rowIndex: r + 1, row: data[r] };
      }
    }
    return null;
  }

  function reserve(wb, cfg, recordId, payload) {
    var sh = ensureLedger(wb);
    var hash = hashPayload(payload);
    var nowIso = new Date().toISOString();
    var found = findRow(sh, cfg.tenantId, recordId);

    if (found) {
      var existingHash = String(found.row[2]);
      var status = String(found.row[3]);
      var claimedAt = new Date(found.row[4]).getTime();
      var ageSec = isNaN(claimedAt) ? 9999 : (Date.now() - claimedAt) / 1000;

      if (existingHash !== hash) {
        return { action: 'CONFLICT', rowIndex: found.rowIndex, status: status, hash: hash };
      }
      if (status === 'COMPLETED' || status === 'SENT') {
        return { action: 'DUPLICATE', rowIndex: found.rowIndex, status: status, hash: hash };
      }
      if (status === 'IN_PROGRESS' && ageSec < (cfg.dedupeWindowSeconds || 60)) {
        return { action: 'IN_PROGRESS', rowIndex: found.rowIndex, status: status, hash: hash };
      }
      return { action: 'NEEDS_REVIEW', rowIndex: found.rowIndex, status: status, hash: hash };
    }

    sh.appendRow([cfg.tenantId, recordId, hash, 'IN_PROGRESS', nowIso, '', 'PENDING', 1, '']);
    return { action: 'PROCEED', rowIndex: sh.getLastRow(), status: 'IN_PROGRESS', hash: hash };
  }

  function markStatus(wb, cfg, recordId, status, notificationStatus, notes) {
    var sh = ensureLedger(wb);
    var found = findRow(sh, cfg.tenantId, recordId);
    if (!found) return false;
    var nowIso = new Date().toISOString();
    sh.getRange(found.rowIndex, 4, 1, 6).setValues([[
      status,
      found.row[4],
      status === 'COMPLETED' ? nowIso : found.row[5],
      notificationStatus || found.row[6],
      Number(found.row[7] || 1),
      MVValidator.safeCell(notes || '', 300)
    ]]);
    return true;
  }

  return {
    LEDGER_TAB: LEDGER_TAB,
    LEDGER_HEADERS: LEDGER_HEADERS,
    hashPayload: hashPayload,
    ensureLedger: ensureLedger,
    reserve: reserve,
    markStatus: markStatus
  };
})();

if (typeof module !== 'undefined') module.exports = MVDedupe;
