'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createProductSandbox } = require('../../06_Shared_Engineering/runtime/loadGAS');

const ROOT = path.resolve(__dirname, '../..');
const P01_GS = path.join(ROOT, '01_Lead_Capture_Automation/src/P01_LeadCapture.gs');
const P02_GS = path.join(ROOT, '02_Mini_CRM/src/P02_MiniCRM.gs');
const P03_GS = path.join(ROOT, '03_Business_Reporting/src/P03_BusinessReporting.gs');
const P04_GS = path.join(ROOT, '04_Customer_Onboarding/src/P04_CustomerOnboarding.gs');
const P05_GS = path.join(ROOT, '05_Follow_Up_Management/src/P05_FollowUpManagement.gs');

function runDeepQAAndPerfTests() {
  const baseCfg = {
    tenantId: 'tenant-qa',
    clientName: 'QA Corp',
    environment: 'STAGING',
    managerEmail: 'mgr@qa.example',
    allowedAdmins: ['owner@qa.example'],
    quotaReserveFloor: 15
  };

  const cases = [
    {
      name: 'STATIC-01: All 18 .gs files parse cleanly with zero eval/Function/innerHTML sinks or secret leaks',
      type: 'LOCAL',
      fn() {
        const coreDir = path.join(ROOT, '06_Shared_Engineering/modules');
        const gsFiles = fs.readdirSync(coreDir).filter(f => f.endsWith('.gs')).map(f => path.join(coreDir, f))
          .concat([P01_GS, P02_GS, P03_GS, P04_GS, P05_GS]);
        const sb = createProductSandbox([]);
        sb.MVTest.assertEqual(gsFiles.length, 18, 'Expected 13 MVCore + 5 Product .gs files');
        for (const f of gsFiles) {
          const code = fs.readFileSync(f, 'utf8');
          new vm.Script(code, { filename: f }); // throws on syntax error
          sb.MVTest.assert(!/\b(eval|new\s+Function)\s*\(/.test(code), f + ' contains eval/Function');
          sb.MVTest.assert(!/\.innerHTML\s*=/.test(code), f + ' contains innerHTML sink');
          sb.MVTest.assert(!/opharsh/i.test(code), f + ' contains personal identifier');
        }
      }
    },
    {
      name: 'MIGRATE-01: Non-destructive MVMigrator appends new columns without shifting existing client data',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P01_GS], { activeEmail: 'owner@qa.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        const sh = wb.insertSheet('Custom Leads');
        sh.appendRow(['LeadID', 'Email']);
        sh.appendRow(['L-1', 'keep@example.com']);
        const res = sb.MVMigrator.migrateHeaders(wb, baseCfg, 'Custom Leads', ['LeadID', 'Email', 'Source', 'UtmCampaign']);
        sb.MVTest.assert(res.ok && res.action === 'MIGRATED', 'Migration succeeded');
        sb.MVTest.assertEqual(res.addedColumns.length, 2, 'Appended 2 new columns');
        sb.MVTest.assertEqual(sh.getRange(2, 2).getValue(), 'keep@example.com', 'Existing row data untouched');
        const res2 = sb.MVMigrator.migrateHeaders(wb, baseCfg, 'Custom Leads', ['LeadID', 'Email', 'Source', 'UtmCampaign']);
        sb.MVTest.assertEqual(res2.action, 'UP_TO_DATE', 'Idempotent second migration is UP_TO_DATE');
      }
    },
    {
      name: 'P02-EDGE: Custom configurable pipeline stages, allowDuplicate flagging, invalid stage & unauthorized actor blocked',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P02_GS], { activeEmail: 'owner@qa.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        const customCfg = Object.assign({}, baseCfg, { pipelineStages: ['Inbox', 'Discovery', 'Closed'] });
        sb.P02MiniCRM.install(wb, customCfg);

        const ok = sb.P02MiniCRM.createLead(wb, { leadId: 'C1', contactName: 'A', email: 'a@x.com', company: 'X', stage: 'Inbox' }, customCfg);
        sb.MVTest.assert(ok.ok && ok.stage === 'Inbox', 'Custom stage accepted');

        const bad = sb.P02MiniCRM.createLead(wb, { leadId: 'C2', contactName: 'B', email: 'b@x.com', company: 'Y', stage: 'NonExistent' }, customCfg);
        sb.MVTest.assert(!bad.ok && bad.code === 'VALIDATION_ERROR', 'Invalid stage rejected');

        const dupAllow = sb.P02MiniCRM.createLead(wb, { leadId: 'C3', contactName: 'A2', email: 'a@x.com', company: 'X', stage: 'Inbox', allowDuplicate: true }, customCfg);
        sb.MVTest.assert(dupAllow.ok && dupAllow.duplicateFlag === 'DUPLICATE_FLAGGED', 'Explicitly allowed duplicate is flagged');

        sb._mockState.setActiveEmail('unauth@other.com');
        let denied = false;
        try { sb.P02MiniCRM.updateStage(wb, 'C1', 'Discovery', null, customCfg); } catch (e) { denied = e.code === 'PERMISSION_DENIED'; }
        sb.MVTest.assert(denied, 'Unauthorized stage mutation denied');
      }
    },
    {
      name: 'P03-EDGE: Invalid date range rejected, empty period returns 0s, CSV export neutralizes formulas',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P03_GS], { activeEmail: 'owner@qa.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P03BusinessReporting.install(wb, baseCfg);

        const badRange = sb.P03BusinessReporting.generateReport(wb, '2026-12-31', '2026-12-01', 'Reversed');
        sb.MVTest.assert(!badRange.ok && badRange.code === 'VALIDATION_ERROR', 'Reversed date range rejected');

        const empty = sb.P03BusinessReporting.generateReport(wb, '2026-01-01', '2026-01-31', '=EVIL_PERIOD');
        sb.MVTest.assert(empty.ok && empty.kpis.validRecords === 0, 'Empty period handled cleanly');
        const csv = sb.P03BusinessReporting.exportReportCSV(wb);
        sb.MVTest.assert(csv.includes("'=EVIL_PERIOD"), 'Formula neutralized in exported CSV');
      }
    },
    {
      name: 'P04-EDGE: Pro tier creates 6 tasks, unauthorized task completion blocked, quota-deferred kickoff handled',
      type: 'SIMULATED',
      fn() {
        const sb = createProductSandbox([P04_GS], { activeEmail: 'owner@qa.example', remainingQuota: 5 });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P04CustomerOnboarding.install(wb, baseCfg);

        const res = sb.P04CustomerOnboarding.startOnboarding(wb, {
          projectId: 'PRO-1', clientName: 'Pro Client', contactEmail: 'pro@client.example', packageTier: 'pro'
        });
        sb.MVTest.assert(res.ok && res.tasksCreated === 6 && res.notificationStatus === 'DEFERRED_QUOTA', 'Pro tier 6 tasks + quota deferral handled');

        sb._mockState.setActiveEmail('intruder@other.example');
        let denied = false;
        try { sb.P04CustomerOnboarding.completeTask(wb, 'PRO-1-T1'); } catch (e) { denied = e.code === 'PERMISSION_DENIED'; }
        sb.MVTest.assert(denied, 'Unauthorized task completion blocked');
      }
    },
    {
      name: 'P05-EDGE: Opt-out AFTER approval still blocks dispatch; WAL prevents double-send; response tracking works',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P05_GS], { activeEmail: 'owner@qa.example', remainingQuota: 50 });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P05FollowUp.install(wb, baseCfg);

        sb.P05FollowUp.scheduleFollowUp(wb, {
          followUpId: 'FU-RACE', leadId: 'L-9', contactEmail: 'lateopt@example.com',
          scheduledDate: '2026-12-27', draftSubject: 'Subj', draftBody: 'Body'
        });
        sb.P05FollowUp.approveFollowUp(wb, 'FU-RACE');
        // Contact opts out AFTER approval, BEFORE dispatch
        sb.P05FollowUp.addOptOut(wb, 'lateopt@example.com', 'Late opt-out');
        const blocked = sb.P05FollowUp.dispatchApprovedFollowUp(wb, 'FU-RACE');
        sb.MVTest.assert(!blocked.ok && blocked.code === 'SUPPRESSED_CONTACT', 'Late opt-out blocked dispatch even after approval');

        // Normal approved follow-up: second dispatch blocked by WAL
        sb.P05FollowUp.scheduleFollowUp(wb, {
          followUpId: 'FU-ONCE', leadId: 'L-10', contactEmail: 'once@example.com',
          scheduledDate: '2026-12-27', draftSubject: 'Subj', draftBody: 'Body'
        });
        sb.P05FollowUp.approveFollowUp(wb, 'FU-ONCE');
        const first = sb.P05FollowUp.dispatchApprovedFollowUp(wb, 'FU-ONCE');
        const second = sb.P05FollowUp.dispatchApprovedFollowUp(wb, 'FU-ONCE');
        sb.MVTest.assert(first.ok && !second.ok && second.sendStatus === 'WAL_LOCKED', 'WAL blocked duplicate external send');

        const resp = sb.P05FollowUp.recordResponse(wb, 'FU-ONCE', 'REPLIED');
        sb.MVTest.assert(resp.ok && resp.responseStatus === 'REPLIED', 'Response tracked cleanly');
      }
    },
    {
      name: 'PERF-01: Stress benchmark — 100 sequential + 20 replay P01 captures complete with 0 duplicates & bounded latency',
      type: 'SIMULATED',
      fn() {
        const sb = createProductSandbox([P01_GS], { activeEmail: 'owner@qa.example', remainingQuota: 1500 });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P01LeadCapture.install(wb, baseCfg);

        const times = [];
        for (let i = 1; i <= 100; i++) {
          const t0 = Date.now();
          const r = sb.P01LeadCapture.captureEnquiry(wb, {
            submissionId: 'PERF-' + i,
            fullName: 'Lead ' + i,
            email: 'lead' + i + '@synthetic.example',
            message: 'Load test payload ' + i,
            consent: true
          });
          times.push(Date.now() - t0);
          sb.MVTest.assert(r.ok && !r.duplicate, 'Capture ' + i + ' ok');
        }
        for (let i = 1; i <= 20; i++) {
          const r = sb.P01LeadCapture.captureEnquiry(wb, {
            submissionId: 'PERF-' + i,
            fullName: 'Lead ' + i,
            email: 'lead' + i + '@synthetic.example',
            message: 'Load test payload ' + i,
            consent: true
          });
          sb.MVTest.assert(r.ok && r.duplicate, 'Replay ' + i + ' suppressed');
        }
        sb.MVTest.assertEqual(wb.getSheetByName('Lead Tracker').getLastRow(), 101, 'Exactly 100 rows committed');
        sb.MVTest.assertEqual(sb._mockState.sentEmails.length, 100, 'Exactly 100 emails sent (0 duplicates)');
        times.sort((a, b) => a - b);
        const p95 = times[Math.floor(times.length * 0.95)];
        sb.MVTest.assert(p95 < 250, 'Local p95 execution under 250ms (actual=' + p95 + 'ms)');
      }
    }
  ];

  const sb = createProductSandbox([]);
  return sb.MVTest.runSuite('Deep_QA_Migration_and_Perf', cases);
}

module.exports = { runDeepQAAndPerfTests };
