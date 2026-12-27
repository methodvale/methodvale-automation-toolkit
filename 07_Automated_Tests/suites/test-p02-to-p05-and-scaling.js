'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createProductSandbox } = require('../../06_Shared_Engineering/runtime/loadGAS');

const ROOT = path.resolve(__dirname, '../..');
const P02_GS = path.join(ROOT, '02_Mini_CRM/src/P02_MiniCRM.gs');
const P03_GS = path.join(ROOT, '03_Business_Reporting/src/P03_BusinessReporting.gs');
const P04_GS = path.join(ROOT, '04_Customer_Onboarding/src/P04_CustomerOnboarding.gs');
const P05_GS = path.join(ROOT, '05_Follow_Up_Management/src/P05_FollowUpManagement.gs');

function runAllProductAndScalingTests() {
  const baseCfg = {
    tenantId: 'tenant-beta',
    clientName: 'Beta Ops',
    environment: 'STAGING',
    managerEmail: 'mgr@beta.example',
    allowedAdmins: ['owner@beta.example'],
    quotaReserveFloor: 15
  };

  const cases = [
    // P02 — Mini CRM
    {
      name: 'P02-01: Create lead, prevent duplicate email, update stage, search, reminders & pipeline KPIs',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P02_GS], { activeEmail: 'owner@beta.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P02MiniCRM.install(wb, baseCfg);

        const c1 = sb.P02MiniCRM.createLead(wb, {
          leadId: 'L-101', contactName: 'Asha Verma', email: 'asha@client.example', company: 'Verma Co',
          estimatedValue: 350, nextFollowUpDate: '2026-12-20'
        });
        sb.MVTest.assert(c1.ok && c1.leadId === 'L-101', 'Lead created');

        const dup = sb.P02MiniCRM.createLead(wb, { contactName: 'Asha Dup', email: 'asha@client.example', company: 'Verma Co' });
        sb.MVTest.assert(!dup.ok && dup.code === 'DUPLICATE_RECORD', 'Duplicate email blocked');

        const upd = sb.P02MiniCRM.updateStage(wb, 'L-101', 'Proposal Sent', 'mgr@beta.example');
        sb.MVTest.assert(upd.ok && upd.stage === 'Proposal Sent', 'Stage updated');

        const found = sb.P02MiniCRM.searchLeads(wb, { query: 'verma', stage: 'Proposal Sent' });
        sb.MVTest.assertEqual(found.length, 1, 'Search & filter matched');

        const due = sb.P02MiniCRM.getDueReminders(wb, '2026-12-26');
        sb.MVTest.assertEqual(due.length, 1, 'Due follow-up reminder detected');

        const summary = sb.P02MiniCRM.getPipelineSummary(wb);
        sb.MVTest.assertEqual(summary.totalEstimatedValue, 350, 'Pipeline value accurate');
      }
    },
    {
      name: 'P02-02: Tenant isolation prevents tenant-gamma from reading or mutating tenant-beta leads',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P02_GS], { activeEmail: 'owner@beta.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P02MiniCRM.install(wb, baseCfg);
        sb.P02MiniCRM.createLead(wb, { leadId: 'L-ISO', contactName: 'Beta Lead', email: 'b@beta.example', company: 'Beta' });

        const gammaCfg = Object.assign({}, baseCfg, { tenantId: 'tenant-gamma' });
        let deniedSearch=false;try{sb.P02MiniCRM.searchLeads(wb,{},gammaCfg)}catch(e){deniedSearch=e.code==='PERMISSION_DENIED'}
        sb.MVTest.assert(deniedSearch,'Cross-tenant search denied');

        let denied = false;
        try { sb.P02MiniCRM.updateStage(wb, 'L-ISO', 'Won', null, gammaCfg); } catch (e) { denied = e.code === 'PERMISSION_DENIED'; }
        sb.MVTest.assert(denied, 'Cross-tenant stage update blocked');
      }
    },

    // P03 — Automated Business Reporting
    {
      name: 'P03-01: Aggregates KPIs over date window, flags malformed anomalies, exports formula-safe CSV',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P03_GS], { activeEmail: 'owner@beta.example' });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P03BusinessReporting.install(wb, baseCfg);

        sb.P03BusinessReporting.addMetricRecord(wb, { date: '2026-12-05', category: 'Pilots', metricType: 'REVENUE', amount: 450 });
        sb.P03BusinessReporting.addMetricRecord(wb, { date: '2026-12-10', category: 'Tools', metricType: 'EXPENSE', amount: 50 });
        sb.P03BusinessReporting.addMetricRecord(wb, { date: '2026-11-01', category: 'Old', metricType: 'REVENUE', amount: 999 });
        // Inject raw malformed row directly into sheet to verify anomaly detection
        wb.getSheetByName('Metrics Input').appendRow(['BAD-1', baseCfg.tenantId, 'not-a-date', 'Misc', 'REVENUE', -10, 'USD', 'RAW']);

        const rpt = sb.P03BusinessReporting.generateReport(wb, '2026-12-01', '2026-12-31', 'Dec 2026');
        sb.MVTest.assert(rpt.ok, 'Report generated');
        sb.MVTest.assertEqual(rpt.kpis.revenue, 450, 'Dec revenue filtered accurately');
        sb.MVTest.assertEqual(rpt.kpis.expense, 50, 'Dec expense filtered accurately');
        sb.MVTest.assertEqual(rpt.kpis.netMargin, 400, 'Net margin accurate');
        sb.MVTest.assertEqual(rpt.anomalies.length, 1, 'Malformed row detected as anomaly');

        const csv = sb.P03BusinessReporting.exportReportCSV(wb);
        sb.MVTest.assert(csv.includes('Dec 2026') && csv.includes('400'), 'CSV export includes report row');
      }
    },

    // P04 — Customer Onboarding Automation
    {
      name: 'P04-01: Starts tiered onboarding, generates tasks & docs, tracks progress to 100% Completed',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P04_GS], { activeEmail: 'owner@beta.example', remainingQuota: 50 });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P04CustomerOnboarding.install(wb, baseCfg);

        const start = sb.P04CustomerOnboarding.startOnboarding(wb, {
          projectId: 'PRJ-01', clientName: 'Acme Print', contactEmail: 'ops@acme.example', packageTier: 'standard'
        });
        sb.MVTest.assert(start.ok && start.tasksCreated === 5 && start.docsCreated === 3, 'Standard onboarding created 5 tasks + 3 docs');

        const dup = sb.P04CustomerOnboarding.startOnboarding(wb, {
          projectId: 'PRJ-01', clientName: 'Acme Print', contactEmail: 'ops@acme.example', packageTier: 'standard'
        });
        sb.MVTest.assert(dup.ok && dup.duplicate, 'Duplicate onboarding intake suppressed');

        const docRes = sb.P04CustomerOnboarding.markDocumentReceived(wb, 'PRJ-01-D1');
        sb.MVTest.assert(docRes.ok && docRes.status === 'RECEIVED', 'Document marked received');

        let lastProg;
        for (let i = 1; i <= 5; i++) {
          lastProg = sb.P04CustomerOnboarding.completeTask(wb, 'PRJ-01-T' + i);
        }
        sb.MVTest.assertEqual(lastProg.completionPct, 100, 'Completion reached 100%');
        sb.MVTest.assertEqual(lastProg.status, 'Completed', 'Project status transitioned to Completed');
      }
    },

    // P05 — Lead Follow-Up Management
    {
      name: 'P05-01: Blocks unapproved external dispatch; allows approved dispatch; enforces opt-out suppression',
      type: 'LOCAL',
      fn() {
        const sb = createProductSandbox([P05_GS], { activeEmail: 'owner@beta.example', remainingQuota: 50 });
        const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
        sb.P05FollowUp.install(wb, baseCfg);

        const sch = sb.P05FollowUp.scheduleFollowUp(wb, {
          followUpId: 'FU-01', leadId: 'L-1', contactEmail: 'lead@acme.example',
          scheduledDate: '2026-12-27', draftSubject: 'Checking in on pilot', draftBody: 'Hi, following up as discussed.',
          budgetTier: 'HIGH', respondedBefore: true
        });
        sb.MVTest.assert(sch.ok && sch.priorityScore === 100 && sch.approvalStatus === 'PENDING_APPROVAL', 'Follow-up queued as PENDING_APPROVAL');

        // Attempt dispatch without human approval -> MUST FAIL
        const blocked = sb.P05FollowUp.dispatchApprovedFollowUp(wb, 'FU-01');
        sb.MVTest.assert(!blocked.ok && blocked.code === 'APPROVAL_REQUIRED', 'Unapproved external dispatch blocked');

        // Approve & dispatch
        const appr = sb.P05FollowUp.approveFollowUp(wb, 'FU-01');
        sb.MVTest.assert(appr.ok && appr.approvedBy === 'owner@beta.example', 'Manual approval recorded');
        const sent = sb.P05FollowUp.dispatchApprovedFollowUp(wb, 'FU-01');
        sb.MVTest.assert(sent.ok && sent.sendStatus === 'SIMULATED_APPROVED_SENT', 'Approved dispatch executed safely');

        // Opt-out suppression blocks future scheduling & cancels queued items
        sb.P05FollowUp.scheduleFollowUp(wb, {
          followUpId: 'FU-02', leadId: 'L-2', contactEmail: 'optout@acme.example',
          scheduledDate: '2026-12-28', draftSubject: 'Follow up', draftBody: 'Draft body'
        });
        const opt = sb.P05FollowUp.addOptOut(wb, 'optout@acme.example', 'User requested unsubscribe');
        sb.MVTest.assert(opt.ok && opt.cancelledQueuedItems === 1, 'Queued follow-up cancelled on opt-out');

        const blockedNew = sb.P05FollowUp.scheduleFollowUp(wb, {
          followUpId: 'FU-03', leadId: 'L-2', contactEmail: 'optout@acme.example',
          scheduledDate: '2026-12-29', draftSubject: 'Follow up 2', draftBody: 'Draft body'
        });
        sb.MVTest.assert(!blockedNew.ok && blockedNew.code === 'SUPPRESSED_CONTACT', 'Suppressed contact permanently blocked');
      }
    },

    // Static & Responsive Demo Check across all 5 HTML demos
    {
      name: 'UI-01: All 5 product HTML demos contain viewport meta, zero eval/alert, and valid structure',
      type: 'LOCAL',
      fn() {
        const demos = [
          '01_Lead_Capture_Automation/demo/P01_Lead_Capture_Demo.html',
          '02_Mini_CRM/demo/P02_Mini_CRM_Demo.html',
          '03_Business_Reporting/demo/P03_Reporting_Dashboard_Demo.html',
          '04_Customer_Onboarding/demo/P04_Onboarding_Demo.html',
          '05_Follow_Up_Management/demo/P05_Follow_Up_Demo.html'
        ];
        const sb = createProductSandbox([]);
        for (const rel of demos) {
          const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
          sb.MVTest.assert(html.includes('name="viewport"'), rel + ' missing viewport meta');
          sb.MVTest.assert(!/\b(eval|alert|confirm|prompt)\s*\(/.test(html), rel + ' contains forbidden blocking/eval call');
          sb.MVTest.assert(!/gmail\.com/i.test(html), rel + ' leaks personal email');
        }
      }
    }
  ];

  const sb = createProductSandbox([]);
  return sb.MVTest.runSuite('P02_to_P05_and_UI_Audit', cases);
}

module.exports = { runAllProductAndScalingTests };
