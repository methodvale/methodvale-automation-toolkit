/**
 * Methodvale P04 — Customer Onboarding Automation (v1.0.1)
 * Target Price: $300–$600 USD (provisional commercial target)
 *
 * Built on MVCore shared modules (01–12).
 * Capabilities:
 * - Structured customer intake capture with idempotency
 * - Automated onboarding checklist generation by package tier
 * - Internal task assignment & completion tracking
 * - Required document collection tracking
 * - Internal kickoff & completion notifications (WAL + quota guarded)
 * - Onboarding completion progress reporting
 */
var P04CustomerOnboarding = (function () {
  var CLIENTS_TAB = 'Onboarding Projects';
  var TASKS_TAB = 'Onboarding Tasks';
  var DOCS_TAB = 'Document Collection';

  var CLIENTS_HEADERS = ['ProjectID', 'TenantID', 'CreatedAt', 'ClientName', 'ContactEmail', 'PackageTier', 'ProjectOwner', 'Status', 'CompletionPct'];
  var TASKS_HEADERS = ['TaskID', 'TenantID', 'ProjectID', 'TaskTitle', 'Assignee', 'DueDays', 'Status', 'CompletedAt'];
  var DOCS_HEADERS = ['DocID', 'TenantID', 'ProjectID', 'DocumentName', 'Required', 'Status', 'ReceivedAt'];

  var DEFAULT_CHECKLISTS = {
    standard: [
      'Confirm scope & kickoff call notes',
      'Verify client Google Workspace access',
      'Provision staging workbook & scripts',
      'Run synthetic QA verification',
      'Deliver handover documentation'
    ],
    pro: [
      'Confirm scope & kickoff call notes',
      'Verify client Google Workspace access',
      'Configure multi-tab schema & data validations',
      'Provision staging workbook & scripts',
      'Run synthetic QA & backup/restore rehearsal',
      'Conduct live client walkthrough & handover'
    ]
  };

  var DEFAULT_DOCS = ['Signed Statement of Work', 'Field & Workflow Requirements Sheet', 'Approved Manager Contact List'];

  function install(wb, clientConfig) {
    var cfg = Object.assign({}, clientConfig || {}, { productCode: 'P04', version: '1.0.1' });
    return MVInstaller.installProduct(wb, cfg, [
      { name: CLIENTS_TAB, headers: CLIENTS_HEADERS },
      { name: TASKS_TAB, headers: TASKS_HEADERS },
      { name: DOCS_TAB, headers: DOCS_HEADERS }
    ], null);
  }

  function startOnboarding(wb, intake, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var req = MVValidator.requireFields(intake, ['projectId', 'clientName', 'contactEmail']);
    if (!req.ok) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, missing: req.missing };
    if ((!MVValidator.isValidEmail(intake.contactEmail)||/^[=+@-]/.test(intake.contactEmail))) return { ok: false, code: MVErrors.CODES.VALIDATION_ERROR, error: 'Invalid contactEmail' };

    if(!MVValidator.validId(intake.projectId)) return {ok:false,code:'VALIDATION_ERROR'};
    var resv = MVDedupe.reserve(wb, cfg, intake.projectId, {
      clientName: intake.clientName,
      contactEmail: MVValidator.normalizeEmail(intake.contactEmail),
      packageTier: intake.packageTier || 'standard'
    });
    if (resv.action === 'DUPLICATE') return { ok: true, duplicate: true, projectId: intake.projectId };
    if (resv.action !== 'PROCEED') return { ok: false, code: MVErrors.CODES.CONFLICT_PAYLOAD, projectId: intake.projectId };

    var tier = (intake.packageTier && Object.prototype.hasOwnProperty.call(DEFAULT_CHECKLISTS,intake.packageTier)) ? intake.packageTier : 'standard';
    var owner = MVValidator.safeCell(intake.projectOwner || cfg.managerEmail || 'Delivery Lead', 120);
    var now = new Date().toISOString();

    wb.getSheetByName(CLIENTS_TAB).appendRow([
      MVValidator.safeCell(intake.projectId, 60),
      cfg.tenantId,
      now,
      MVValidator.safeCell(intake.clientName, 120),
      MVValidator.neutralizeFormula(MVValidator.normalizeEmail(intake.contactEmail)),
      tier,
      owner,
      'In Progress',
      0
    ]);

    var taskSh = wb.getSheetByName(TASKS_TAB);
    var tasks = DEFAULT_CHECKLISTS[tier];
    for (var i = 0; i < tasks.length; i++) {
      taskSh.appendRow([
        intake.projectId + '-T' + (i + 1),
        cfg.tenantId,
        intake.projectId,
        tasks[i],
        owner,
        (i + 1) * 2,
        'PENDING',
        ''
      ]);
    }

    var docSh = wb.getSheetByName(DOCS_TAB);
    for (var d = 0; d < DEFAULT_DOCS.length; d++) {
      docSh.appendRow([
        intake.projectId + '-D' + (d + 1),
        cfg.tenantId,
        intake.projectId,
        DEFAULT_DOCS[d],
        'YES',
        'AWAITING',
        ''
      ]);
    }

    var notify = MVNotify.sendInternal(cfg, 'ONB-' + intake.projectId, '[Onboarding Started] ' + intake.clientName, 'Tasks created: ' + tasks.length + ' | Docs requested: ' + DEFAULT_DOCS.length, wb);
    MVDedupe.markStatus(wb, cfg, intake.projectId, 'COMPLETED', notify.status, 'Onboarding initialized');
    return { ok: true, projectId: intake.projectId, tasksCreated: tasks.length, docsCreated: DEFAULT_DOCS.length, notificationStatus: notify.status };
  }

  function completeTask(wb, taskId, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(TASKS_TAB);
    var rows = sh.getDataRange().getValues();
    var projectId = null;
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(taskId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        projectId = String(rows[r][2]);
        sh.getRange(r + 1, 7, 1, 2).setValues([['DONE', new Date().toISOString()]]);
        break;
      }
    }
    if (!projectId) return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Task not found' };
    return recalculateProgress(wb, projectId, cfg);
  }

  function markDocumentReceived(wb, docId, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    MVAuth.requireAdmin(cfg);
    var sh = wb.getSheetByName(DOCS_TAB);
    var rows = sh.getDataRange().getValues();
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0]) === String(docId)) {
        MVAuth.assertTenantIsolation(cfg, rows[r][1]);
        sh.getRange(r + 1, 6, 1, 2).setValues([['RECEIVED', new Date().toISOString()]]);
        return { ok: true, docId: docId, status: 'RECEIVED' };
      }
    }
    return { ok: false, code: MVErrors.CODES.STORAGE_ERROR, error: 'Document not found' };
  }

  function recalculateProgress(wb, projectId, cfgOverride) {
    var cfg = MVConfig.load(cfgOverride);
    MVConfig.assertWorkbook(wb,cfg);
    MVAuth.requireAdmin(cfg);
    var tRows = wb.getSheetByName(TASKS_TAB).getDataRange().getValues();
    var total = 0;
    var done = 0;
    for (var r = 1; r < tRows.length; r++) {
      if (String(tRows[r][1]) === cfg.tenantId && String(tRows[r][2]) === String(projectId)) {
        total++;
        if (String(tRows[r][6]) === 'DONE') done++;
      }
    }
    var pct = total > 0 ? Math.round((done / total) * 100) : 0;
    var status = pct === 100 ? 'Completed' : 'In Progress';

    var cSh = wb.getSheetByName(CLIENTS_TAB);
    var cRows = cSh.getDataRange().getValues();
    for (var i = 1; i < cRows.length; i++) {
      if (String(cRows[i][0]) === String(projectId) && String(cRows[i][1]) === cfg.tenantId) {
        cSh.getRange(i + 1, 8, 1, 2).setValues([[status, pct]]);
        break;
      }
    }
    return { ok: true, projectId: projectId, completedTasks: done, totalTasks: total, completionPct: pct, status: status };
  }

  return {
    CLIENTS_TAB: CLIENTS_TAB,
    TASKS_TAB: TASKS_TAB,
    DOCS_TAB: DOCS_TAB,
    install: install,
    startOnboarding: MVAuth.serialized(startOnboarding),
    completeTask: MVAuth.serialized(completeTask),
    markDocumentReceived: MVAuth.serialized(markDocumentReceived),
    recalculateProgress: MVAuth.serialized(recalculateProgress)
  };
})();

if (typeof module !== 'undefined') module.exports = P04CustomerOnboarding;

function installP04() { return P04CustomerOnboarding.install(SpreadsheetApp.getActiveSpreadsheet(),MVConfig.load()); }
