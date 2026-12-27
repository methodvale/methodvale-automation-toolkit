/**
 * MVCore Module 13: Non-Destructive Schema Migrator
 * Safely verifies existing sheet headers and appends new columns ONLY at the end
 * without shifting, reordering, or overwriting existing client data.
 */
var MVMigrator = (function () {
  function migrateHeaders(wb, cfg, sheetName, expectedHeaders) {
    var sh = wb.getSheetByName(sheetName);
    if (!sh) {
      sh = wb.insertSheet(sheetName);
      sh.appendRow(expectedHeaders);
      sh.setFrozenRows(1);
      MVAudit.log(cfg, 'INFO', 'MVMigrator', 'SHEET_CREATED', { sheetName: sheetName, columns: expectedHeaders.length }, wb);
      return { ok: true, action: 'CREATED', addedColumns: expectedHeaders.slice() };
    }

    var lastCol = sh.getLastColumn();
    var existing = lastCol > 0 ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    if (existing.length === 0) {
      sh.appendRow(expectedHeaders);
      sh.setFrozenRows(1);
      return { ok: true, action: 'INITIALIZED', addedColumns: expectedHeaders.slice() };
    }

    if (existing.some(function(h, i) { return h !== expectedHeaders[i]; })) {
      throw MVErrors.create('STORAGE_ERROR', 'Existing schema is not an exact prefix; manual migration required.');
    }
    // Verify no breaking rename/removal of existing columns
    var added = [];
    for (var i = 0; i < expectedHeaders.length; i++) {
      var colName = String(expectedHeaders[i]).trim();
      if (existing.indexOf(colName) === -1) {
        added.push(colName);
      }
    }

    if (added.length > 0) {
      var startCol = existing.length + 1;
      sh.getRange(1, startCol, 1, added.length).setValues([added]);
      MVAudit.log(cfg, 'INFO', 'MVMigrator', 'COLUMNS_APPENDED', { sheetName: sheetName, added: added }, wb);
      return { ok: true, action: 'MIGRATED', addedColumns: added, totalColumns: existing.length + added.length };
    }

    return { ok: true, action: 'UP_TO_DATE', addedColumns: [], totalColumns: existing.length };
  }

  return { migrateHeaders: migrateHeaders };
})();

if (typeof module !== 'undefined') module.exports = MVMigrator;
