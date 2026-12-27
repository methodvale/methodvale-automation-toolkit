/**
 * MVCore Module 09: Backup & Recovery Manager
 * Captures deterministic workbook snapshots (sheet values + checksum)
 * and restores sheets cleanly with verification diffing.
 */
var MVBackup = (function () {
  function captureSnapshot(wb, cfg) {
    var sheets = wb.getSheets();
    var data = {};
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      var lr = sh.getLastRow();
      var lc = sh.getLastColumn();
      data[sh.getName()] = (lr > 0 && lc > 0) ? sh.getRange(1, 1, lr, lc).getValues() : [];
    }
    var payloadStr = JSON.stringify(data);
    var checksum = MVDedupe.hashPayload({ snapshot: payloadStr });
    return {
      tenantId: cfg.tenantId,
      productCode: cfg.productCode,
      version: cfg.version,
      capturedAt: new Date().toISOString(),
      checksum: checksum,
      sheets: data
    };
  }

  function restoreSnapshot(wb, cfg, snapshot) {
    if (!snapshot || !snapshot.sheets) {
      throw MVErrors.create('STORAGE_ERROR', 'Invalid snapshot object.');
    }
    MVAuth.assertTenantIsolation(cfg, snapshot.tenantId);
    var verifyHash = MVDedupe.hashPayload({ snapshot: JSON.stringify(snapshot.sheets) });
    if (verifyHash !== snapshot.checksum) {
      throw MVErrors.create('STORAGE_ERROR', 'Snapshot checksum mismatch; aborting restore.');
    }
    var names = Object.keys(snapshot.sheets);
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var rows = snapshot.sheets[name];
      var sh = wb.getSheetByName(name) || wb.insertSheet(name);
      sh.clearContents();
      if (rows.length > 0 && rows[0].length > 0) {
        sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      }
    }
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    MVAudit.log(cfg, 'INFO', 'MVBackup', 'SNAPSHOT_RESTORED', { sheetCount: names.length, checksum: snapshot.checksum }, wb);
    return { ok: true, restoredSheets: names.length, checksum: snapshot.checksum };
  }

  return { captureSnapshot: captureSnapshot, restoreSnapshot: restoreSnapshot };
})();

if (typeof module !== 'undefined') module.exports = MVBackup;
