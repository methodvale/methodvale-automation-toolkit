/**
 * MVCore Module 09: Backup & Recovery Manager
 * Captures deterministic workbook snapshots (sheet values + checksum)
 * and restores sheets cleanly with verification diffing.
 */
var MVBackup = (function () {
  function captureSnapshot(wb, cfg) {
    MVConfig.assertWorkbook(wb,cfg);MVAuth.requireAdmin(cfg);
    var sheets = wb.getSheets();
    var data = Object.create(null);
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      var lr = sh.getLastRow();
      var lc = sh.getLastColumn();
      if(lr>0 && lc>0) {
        var range=sh.getRange(1,1,lr,lc), vals=range.getValues(), forms=range.getFormulas ? range.getFormulas():[];
        data[sh.getName()] = vals.map(function(row,r){return row.map(function(v,c){return forms[r] && forms[r][c] ? {formula:forms[r][c]} : v instanceof Date ? {date:v.toISOString()} : v;});});
      } else data[sh.getName()]=[];
    }
    var payloadStr = JSON.stringify(data);
    var checksum = MVDedupe.hashPayload({ snapshot: payloadStr });
    return {
      workbookId:wb.getId(),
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
    MVConfig.assertWorkbook(wb,cfg);MVAuth.requireAdmin(cfg);
    if(MVConfig.load().environment!=='TEST' || cfg.environment!=='TEST' || snapshot.workbookId!==wb.getId() || snapshot.productCode!==cfg.productCode) throw MVErrors.create('PERMISSION_DENIED','Restore restricted to original TEST workbook');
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
        sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows.map(function(row){return row.map(function(v){return v && v.formula ? v.formula : v && v.date ? new Date(v.date) : typeof v==='string' ? MVValidator.neutralizeFormula(v) : v;});}));
      }
    }
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    MVAudit.log(cfg, 'INFO', 'MVBackup', 'SNAPSHOT_RESTORED', { sheetCount: names.length, checksum: snapshot.checksum }, wb);
    return { ok: true, restoredSheets: names.length, checksum: snapshot.checksum };
  }

  return { captureSnapshot: captureSnapshot, restoreSnapshot: restoreSnapshot };
})();

if (typeof module !== 'undefined') module.exports = MVBackup;
