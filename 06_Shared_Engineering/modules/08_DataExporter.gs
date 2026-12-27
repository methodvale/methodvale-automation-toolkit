/**
 * MVCore Module 08: Formula-Safe Data Exporter (CSV & JSON)
 */
var MVExport = (function () {
  function csvEscape(val) {
    var safe = MVValidator.neutralizeFormula(val === null || val === undefined ? '' : String(val));
    if (/[",\r\n]/.test(safe)) {
      return '"' + safe.replace(/"/g, '""') + '"';
    }
    return safe;
  }

  function sheetToCSV(wb, sheetName, filterFn) {
    var cfg=MVConfig.load();MVConfig.assertWorkbook(wb,cfg);MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(sheetName);
    if (!sh) throw MVErrors.create('STORAGE_ERROR', 'Sheet not found for export: ' + sheetName);
    var rows = sh.getDataRange().getValues();
    if (!rows.length) return '';
    var headers = rows[0];
    var tenantCol=headers.indexOf('TenantID');
    if(tenantCol<0) throw MVErrors.create('PERMISSION_DENIED','Export requires TenantID column');
    var out = [headers.map(csvEscape).join(',')];
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][tenantCol])===cfg.tenantId && (!filterFn || filterFn(rows[i], headers))) {
        out.push(rows[i].map(csvEscape).join(','));
      }
    }
    return out.join('\n');
  }

  function sheetToJSON(wb, sheetName, filterFn) {
    var cfg=MVConfig.load();MVConfig.assertWorkbook(wb,cfg);MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(sheetName);
    if (!sh) throw MVErrors.create('STORAGE_ERROR', 'Sheet not found for export: ' + sheetName);
    var rows = sh.getDataRange().getValues();
    if (rows.length < 2) return [];
    var headers = rows[0];
    var tenantCol=headers.indexOf('TenantID');
    if(tenantCol<0) throw MVErrors.create('PERMISSION_DENIED','Export requires TenantID column');
    var items = [];
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][tenantCol])!==cfg.tenantId || (filterFn && !filterFn(rows[i], headers))) continue;
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        obj[String(headers[c])] = rows[i][c];
      }
      items.push(obj);
    }
    return items;
  }

  return { csvEscape: csvEscape, sheetToCSV: sheetToCSV, sheetToJSON: sheetToJSON };
})();

if (typeof module !== 'undefined') module.exports = MVExport;
