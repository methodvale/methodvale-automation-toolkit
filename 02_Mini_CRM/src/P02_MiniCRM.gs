/**
 * Methodvale P02 — Google Sheets Mini CRM (v1.0.1)
 * Target Price: $250–$400 USD (provisional commercial target)
 *
 * Built on MVCore shared modules (01–12).
 * Capabilities:
 * - Centralized lead & contact database
 * - Configurable sales pipeline stages
 * - Lead assignment & ownership tracking
 * - Follow-up reminder scheduling & due-today scan
 * - Search & multi-criteria filtering
 * - Activity history log
 * - Duplicate email detection & merge/flagging
 * - Pipeline KPI reporting summary
 */
var P02MiniCRM = (function () {
  var LEADS_TAB = 'CRM Leads';
  var CONTACTS_TAB = 'Contacts';
  var ACTIVITY_TAB = 'Activity History';
  var DEFAULT_STAGES = ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'];

  var LEADS_HEADERS = [
    'LeadID', 'TenantID', 'CreatedAt', 'UpdatedAt', 'ContactName', 'Email',
    'Company', 'Stage', 'Owner', 'EstimatedValue', 'Currency', 'NextFollowUpDate',
    'DuplicateFlag', 'Notes'
  ];
  var CONTACTS_HEADERS = ['ContactID', 'TenantID', 'Name', 'Email', 'Phone', 'Company', 'Role', 'CreatedAt'];
  var ACTIVITY_HEADERS = ['ActivityID', 'Timestamp', 'TenantID', 'LeadID', 'Actor', 'Type', 'Summary'];

  function getStages(cfg) {
    return (cfg && Array.isArray(cfg.pipelineStages) && cfg.pipelineStages.length > 0)
      ? cfg.pipelineStages
      : DEFAULT_STAGES;
  }

  function install(wb, clientConfig) {
    var cfg = Object.assign({}, clientConfig || {}, { productCode: 'P02', version: '1.0.1' });
    return MVInstaller.installProduct(wb, cfg, [
      { name: LEADS_TAB, headers: LEADS_HEADERS },
      { name: CONTACTS_TAB, headers: CONTACTS_HEADERS },
      { name: ACTIVITY_TAB, headers: ACTIVITY_HEADERS }
    ], null);
  }

  function logActivity(wb, cfg, leadId, type, summary) {
    var sh = wb.getSheetByName(ACTIVITY_TAB);
    if (!sh) return;
    sh.appendRow([
      'ACT-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      new Date().toISOString(),
      cfg.tenantId,
      MVValidator.safeCell(leadId, 60),
      MVAuth.getActorEmail() || 'system',
      MVValidator.safeCell(type, 40),
      MVValidator.safeCell(summary, 400)
    ]);
  }

  function findDuplicateByEmail(wb, cfg, normalizedEmail) {
    var sh = wb.getSheetByName(LEADS_TAB);
    if (!sh) return null;
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][1]) === cfg.tenantId && String(rows[r][5]).toLowerCase() === normalizedEmail.toLowerCase()) {
        return { rowIndex: r + 1, leadId: rows[r][0], stage: rows[r][7] };
      }
    }
    return null;
  }

  function createLead(wb, data, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var req = MVValidator.requireFields(data, ['contactName', 'email', 'company']);
    if (!req.ok) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, missing: req.missing };
    if ((!MVValidator.isValidEmail(data.email)||/^[=+@-]/.test(data.email))) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid email' };

    if (!MVValidator.validatePhone(data.phone === undefined ? '' : data.phone).valid || (data.leadId && !MVValidator.validId(data.leadId))) return {ok:false,code:'VALIDATION_ERROR'};
    if(data.nextFollowUpDate && !MVValidator.validDate(data.nextFollowUpDate)) return {ok:false,code:'VALIDATION_ERROR'};
    var stages = getStages(cfg);
    var stage = data.stage || stages[0];
    if (stages.indexOf(stage) === -1) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid stage: ' + stage };

    var normEmail = MVValidator.normalizeEmail(data.email);
    var existing = findDuplicateByEmail(wb, cfg, normEmail);
    if (existing && data.allowDuplicate !== true) {
      return { ok: false, code: MVErrors.CODES.DUPLICATE_RECORD, existingLeadId: existing.leadId, existingStage: existing.stage };
    }

    var leadId = data.leadId ? MVValidator.safeCell(data.leadId, 60) : ('CRM-' + Date.now() + '-' + Math.floor(Math.random() * 1000));
    var now = new Date().toISOString();
    var sh = wb.getSheetByName(LEADS_TAB);
    if(sh.getDataRange().getValues().slice(1).some(function(r){return String(r[0])===leadId;})) return {ok:false,code:'DUPLICATE_RECORD'};
    sh.appendRow([
      leadId,
      cfg.tenantId,
      now,
      now,
      MVValidator.safeCell(data.contactName, 120),
      MVValidator.neutralizeFormula(normEmail),
      MVValidator.safeCell(data.company, 120),
      stage,
      MVValidator.safeCell(data.owner || cfg.managerEmail || 'Unassigned', 120),
      Number(data.estimatedValue) || 0,
      MVValidator.safeCell(data.currency || 'USD', 10),
      MVValidator.safeCell(data.nextFollowUpDate || '', 25),
      existing ? 'DUPLICATE_FLAGGED' : 'UNIQUE',
      MVValidator.safeCell(data.notes || '', 500)
    ]);

    var cSh = wb.getSheetByName(CONTACTS_TAB);
    if (cSh) {
      cSh.appendRow([
        'CON-' + leadId,
        cfg.tenantId,
        MVValidator.safeCell(data.contactName, 120),
        MVValidator.neutralizeFormula(normEmail),
        MVValidator.validatePhone(data.phone || '').value,
        MVValidator.safeCell(data.company, 120),
        MVValidator.safeCell(data.role || '', 80),
        now
      ]);
    }
    logActivity(wb, cfg, leadId, 'LEAD_CREATED', 'Created in stage ' + stage);
    return { ok: true, leadId: leadId, stage: stage, duplicateFlag: existing ? 'DUPLICATE_FLAGGED' : 'UNIQUE' };
  }

  function updateStage(wb, leadId, newStage, owner, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    MVAuth.requireAdmin(cfg);
    var stages = getStages(cfg);
    if (stages.indexOf(newStage) === -1) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Unsupported stage' };

    var sh = wb.getSheetByName(LEADS_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(leadId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        var prevStage = rows[r][7];
        sh.getRange(r + 1, 4, 1, 1).setValue(new Date().toISOString());
        sh.getRange(r + 1, 8, 1, 1).setValue(newStage);
        if (owner) sh.getRange(r + 1, 9, 1, 1).setValue(MVValidator.safeCell(owner, 120));
        logActivity(wb, cfg, leadId, 'STAGE_CHANGED', prevStage + ' -> ' + newStage);
        return { ok: true, leadId: leadId, previousStage: prevStage, stage: newStage };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Lead not found' };
  }

  function searchLeads(wb, filters, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(LEADS_TAB);
    var rows = sh.getDataRange().getValues();
    var q = filters && filters.query ? String(filters.query).toLowerCase() : '';
    var stageFilter = filters && filters.stage ? String(filters.stage) : '';
    var ownerFilter = filters && filters.owner ? String(filters.owner).toLowerCase() : '';
    var results = [];
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][1]) !== cfg.tenantId) continue;
      if (stageFilter && String(rows[r][7]) !== stageFilter) continue;
      if (ownerFilter && String(rows[r][8]).toLowerCase() !== ownerFilter) continue;
      if (q) {
        var hay = (rows[r][4] + ' ' + rows[r][5] + ' ' + rows[r][6] + ' ' + rows[r][13]).toLowerCase();
        if (hay.indexOf(q) === -1) continue;
      }
      results.push({
        leadId: rows[r][0],
        contactName: rows[r][4],
        email: rows[r][5],
        company: rows[r][6],
        stage: rows[r][7],
        owner: rows[r][8],
        estimatedValue: Number(rows[r][9]) || 0,
        currency: rows[r][10],
        nextFollowUpDate: rows[r][11]
      });
    }
    return results;
  }

  function getDueReminders(wb, asOfIsoDate, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var cutoff = asOfIsoDate || new Date().toISOString().slice(0, 10);
    var all = searchLeads(wb, {}, cfg);
    return all.filter(function (lead) {
      return lead.nextFollowUpDate && String(lead.nextFollowUpDate).slice(0, 10) <= cutoff && lead.stage !== 'Won' && lead.stage !== 'Lost';
    });
  }

  function getPipelineSummary(wb, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var all = searchLeads(wb, {}, cfg);
    var byStage = Object.create(null);
    var totalValue = 0;
    for (var i = 0; i < all.length; i++) {
      var s = all[i].stage;
      byStage[s] = (byStage[s] || 0) + 1;
      totalValue += all[i].estimatedValue;
    }
    return { totalLeads: all.length, totalEstimatedValue: totalValue, byStage: byStage };
  }

  return {
    LEADS_TAB: LEADS_TAB,
    CONTACTS_TAB: CONTACTS_TAB,
    ACTIVITY_TAB: ACTIVITY_TAB,
    DEFAULT_STAGES: DEFAULT_STAGES,
    install: install,
    createLead: MVAuth.serialized(createLead),
    updateStage: MVAuth.serialized(updateStage),
    searchLeads: searchLeads,
    getDueReminders: getDueReminders,
    getPipelineSummary: getPipelineSummary
  };
})();

if (typeof module !== 'undefined') module.exports = P02MiniCRM;

function installP02() { return P02MiniCRM.install(SpreadsheetApp.getActiveSpreadsheet(),MVConfig.load()); }
