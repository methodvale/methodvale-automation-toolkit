/**
 * Methodvale P03 — Automated Business Reporting (v1.0.1)
 * Target Price: $250–$500 USD (provisional commercial target)
 *
 * Built on MVCore shared modules (01–12).
 * Capabilities:
 * - Configurable KPI aggregation from Google Sheets operational data
 * - Date-range filtering (weekly, monthly, custom windows)
 * - Data validation & anomaly detection (missing dates, negative/non-numeric amounts)
 * - Automated summary generation written to Report Output tab
 * - Formula-safe CSV & JSON export
 */
var P03BusinessReporting = (function () {
  var DATA_TAB = 'Metrics Input';
  var REPORT_TAB = 'Generated Reports';
  var DATA_HEADERS = ['RecordID', 'TenantID', 'Date', 'Category', 'MetricType', 'Amount', 'Currency', 'Status'];
  var REPORT_HEADERS = ['ReportID', 'TenantID', 'PeriodLabel', 'StartDate', 'EndDate', 'RevenueTotal', 'ExpenseTotal', 'NetMargin', 'RecordCount', 'AnomalyCount', 'GeneratedAt'];

  function install(wb, clientConfig) {
    var cfg = Object.assign({}, clientConfig || {}, { productCode: 'P03', version: '1.0.1' });
    return MVInstaller.installProduct(wb, cfg, [
      { name: DATA_TAB, headers: DATA_HEADERS },
      { name: REPORT_TAB, headers: REPORT_HEADERS }
    ], null);
  }

  function validateRow(row) {
    var errors = [];
    var dateStr = String(row[2] || '').slice(0, 10);
    if (!MVValidator.validDate(dateStr)) errors.push('INVALID_DATE');
    var metricType = String(row[4] || '').toUpperCase();
    if (metricType !== 'REVENUE' && metricType !== 'EXPENSE' && metricType !== 'LEAD') errors.push('INVALID_METRIC_TYPE');
    var amt = Number(row[5]);
    if (!Number.isFinite(amt) || row[5]==='' || row[5]===null || amt < 0) errors.push('INVALID_AMOUNT');
    return { ok: errors.length === 0, errors: errors, date: dateStr, metricType: metricType, amount: amt };
  }

  function addMetricRecord(wb, record, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var req = MVValidator.requireFields(record, ['date', 'category', 'metricType']);
    if (!req.ok) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, missing: req.missing };
    if ((record.recordId && !MVValidator.validId(record.recordId)) || record.amount===undefined || record.amount===null || String(record.amount).trim()==='' || !MVValidator.validDate(record.date)) return {ok:false,code:'VALIDATION_ERROR'};
    var row = [
      record.recordId || ('MET-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
      cfg.tenantId,
      MVValidator.safeCell(record.date, 20),
      MVValidator.safeCell(record.category, 80),
      MVValidator.safeCell(String(record.metricType).toUpperCase(), 30),
      Number(record.amount),
      MVValidator.safeCell(record.currency || 'USD', 10),
      MVValidator.safeCell(record.status || 'VERIFIED', 30)
    ];
    var check = validateRow(row);
    if (!check.ok) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, errors: check.errors };
    if(wb.getSheetByName(DATA_TAB).getDataRange().getValues().slice(1).some(function(r){return String(r[0])===row[0];})) return {ok:false,code:'DUPLICATE_RECORD'};
    wb.getSheetByName(DATA_TAB).appendRow(row);
    return { ok: true, recordId: row[0] };
  }

  function generateReport(wb, startDate, endDate, periodLabel, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate)) || startDate > endDate) {
      return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid date range' };
    }

    var sh = wb.getSheetByName(DATA_TAB);
    if (!sh) return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Metrics Input tab missing' };
    var rows = sh.getDataRange().getValues();

    var revenue = 0;
    var expense = 0;
    var leads = 0;
    var count = 0;
    var anomalies = [];
    var byCategory = Object.create(null);
    var currency=null;

    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][1]) !== cfg.tenantId) continue;
      var v = validateRow(rows[r]);
      if (!v.ok) {
        anomalies.push({ row: r + 1, recordId: rows[r][0], errors: v.errors });
        continue;
      }
      if (v.date < startDate || v.date > endDate) continue;
      if(currency===null) currency=String(rows[r][6]);
      if(currency!==String(rows[r][6])) return {ok:false,code:'MIXED_CURRENCY'};
      count++;
      var cat = String(rows[r][3] || 'Uncategorized');
      byCategory[cat] = (byCategory[cat] || 0) + v.amount;
      if (v.metricType === 'REVENUE') revenue += v.amount;
      else if (v.metricType === 'EXPENSE') expense += v.amount;
      else if (v.metricType === 'LEAD') leads += v.amount;
    }

    var net = Math.round((revenue - expense) * 100) / 100;
    revenue = Math.round(revenue * 100) / 100;
    expense = Math.round(expense * 100) / 100;

    var reportId = 'RPT-' + Date.now();
    var now = new Date().toISOString();
    var outSh = wb.getSheetByName(REPORT_TAB);
    if (outSh) {
      outSh.appendRow([reportId, cfg.tenantId, MVValidator.safeCell(periodLabel || 'Custom', 60), startDate, endDate, revenue, expense, net, count, anomalies.length, now]);
    }
    MVAudit.log(cfg, 'INFO', 'P03BusinessReporting', 'REPORT_GENERATED', { reportId: reportId, count: count, anomalies: anomalies.length }, wb);

    return {
      ok: true,
      reportId: reportId,
      periodLabel: periodLabel || 'Custom',
      startDate: startDate,
      endDate: endDate,
      kpis: { revenue: revenue, expense: expense, netMargin: net, leadCount: leads, validRecords: count },
      byCategory: byCategory,
      anomalies: anomalies
    };
  }

  function exportReportCSV(wb) {
    var cfg=MVConfig.load();MVConfig.assertWorkbook(wb,cfg);MVAuth.requireAdmin(cfg);
    return MVExport.sheetToCSV(wb, REPORT_TAB,function(r){return r[1]===cfg.tenantId;});
  }

  return {
    DATA_TAB: DATA_TAB,
    REPORT_TAB: REPORT_TAB,
    install: install,
    addMetricRecord: MVAuth.serialized(addMetricRecord),
    generateReport: MVAuth.serialized(generateReport),
    exportReportCSV: exportReportCSV
  };
})();

if (typeof module !== 'undefined') module.exports = P03BusinessReporting;

function installP03() { return P03BusinessReporting.install(SpreadsheetApp.getActiveSpreadsheet(),MVConfig.load()); }
