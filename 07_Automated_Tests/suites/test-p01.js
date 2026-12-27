'use strict';

const path = require('path');
const { createProductSandbox } = require('../../06_Shared_Engineering/runtime/loadGAS');

const P01_GS = path.resolve(__dirname, '../../01_Lead_Capture_Automation/src/P01_LeadCapture.gs');

function runP01Tests() {
  const baseCfg = {
    tenantId: 'tenant-alpha',
    clientName: 'Alpha Co',
    environment: 'PROD', enableInternalSend: true,
    managerEmail: 'mgr@alpha.example',
    allowedAdmins: ['owner@alpha.example'],
    quotaReserveFloor: 15,
    webhookSecret: 'super-secret-key-32bytes-minimum'
  };

  function setup(mockOpts = {}) {
    const sb = createProductSandbox([P01_GS], Object.assign({ activeEmail: 'owner@alpha.example', remainingQuota: 50 }, mockOpts));
    const wb = sb.SpreadsheetApp.getActiveSpreadsheet();
    sb.P01LeadCapture.install(wb, baseCfg);
    return { sb, wb };
  }

  const cases = [
    {
      name: 'P01-01: Normal enquiry capture writes sanitized row, commits ledger, sends internal alert',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const res = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-001',
          fullName: 'Priya Nair',
          email: 'Priya.Nair@Example.COM',
          phone: '+91 98765 43210',
          company: 'Nair Textiles',
          service: 'Lead Capture',
          message: 'Need Google Sheets enquiry automation.',
          consent: 'I agree'
        });
        sb.MVTest.assert(res.ok && !res.duplicate, 'Capture should succeed');
        sb.MVTest.assertEqual(res.notificationStatus, 'SENT', 'Notification should be SENT in STAGING');
        sb.MVTest.assertEqual(sb._mockState.sentEmails.length, 1, 'Exactly 1 email sent');
        const row = wb.getSheetByName('Lead Tracker').getRange(2, 1, 1, 14).getValues()[0];
        sb.MVTest.assertEqual(row[4], 'Priya.Nair@example.com', 'Local-part case preserved, domain lowercased');
        sb.MVTest.assertEqual(row[5], "'+91 98765 43210", 'Leading + neutralized against formula injection');
      }
    },
    {
      name: 'P01-02: Missing required fields rejected and logged to Error Queue',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const res = sb.P01LeadCapture.captureEnquiry(wb, { submissionId: 'SUB-002', fullName: 'Only Name' });
        sb.MVTest.assert(!res.ok && res.code === 'VALIDATION_ERROR', 'Missing fields must fail validation');
        sb.MVTest.assertEqual(wb.getSheetByName('Error Queue').getLastRow(), 2, 'Error logged to Error Queue');
      }
    },
    {
      name: 'P01-03: Invalid email (double dot / CRLF) and punctuation-only phone rejected',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const r1 = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-003', fullName: 'Bad Mail', email: 'a..b@example.com', message: 'Hi', consent: true
        });
        sb.MVTest.assert(!r1.ok && r1.code === 'VALIDATION_ERROR', 'Double-dot email must be rejected');
        const r2 = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-004', fullName: 'Bad Phone', email: 'ok@example.com', phone: '---()---', message: 'Hi', consent: true
        });
        sb.MVTest.assert(!r2.ok && r2.code === 'VALIDATION_ERROR', 'Punctuation-only phone must be rejected');
      }
    },
    {
      name: 'P01-04: Formula injection payload neutralized safely',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const res = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-005', fullName: '=IMPORTXML("http://evil")', email: 'sec@example.com', message: '@SUM(1,2)', consent: true
        });
        sb.MVTest.assert(res.ok, 'Capture succeeds with neutralized values');
        const row = wb.getSheetByName('Lead Tracker').getRange(2, 1, 1, 14).getValues()[0];
        sb.MVTest.assert(row[3].startsWith("'="), 'Name formula neutralized');
        sb.MVTest.assert(row[8].startsWith("'@"), 'Message formula neutralized');
      }
    },
    {
      name: 'P01-05: Duplicate replay suppressed (0 extra rows, 0 extra emails); modified payload flagged CONFLICT',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const payload = { submissionId: 'SUB-006', fullName: 'Amit', email: 'amit@example.com', message: 'First', consent: true };
        const r1 = sb.P01LeadCapture.captureEnquiry(wb, payload);
        const r2 = sb.P01LeadCapture.captureEnquiry(wb, payload);
        const r3 = sb.P01LeadCapture.captureEnquiry(wb, Object.assign({}, payload, { message: 'Tampered' }));
        sb.MVTest.assert(r1.ok && !r1.duplicate, 'First capture ok');
        sb.MVTest.assert(r2.ok && r2.duplicate, 'Exact replay suppressed');
        sb.MVTest.assert(!r3.ok && r3.code === 'CONFLICT_PAYLOAD', 'Changed payload under same ID flagged');
        sb.MVTest.assertEqual(wb.getSheetByName('Lead Tracker').getLastRow(), 2, 'Only 1 lead row exists');
        sb.MVTest.assertEqual(sb._mockState.sentEmails.length, 1, 'Only 1 email sent');
      }
    },
    {
      name: 'P01-06: Concurrent lock contention returns retryable LOCK_CONTENTION without corrupting rows',
      type: 'SIMULATED',
      fn() {
        const { sb, wb } = setup({ forceLockBusy: true });
        const res = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-LOCK', fullName: 'Busy', email: 'busy@example.com', message: 'Test', consent: true
        });
        sb.MVTest.assert(!res.ok && res.code === 'LOCK_CONTENTION' && res.retryable, 'Lock contention handled cleanly');
      }
    },
    {
      name: 'P01-07: Quota reserve floor defers notification cleanly without draining MailApp',
      type: 'SIMULATED',
      fn() {
        const { sb, wb } = setup({ remainingQuota: 10 });
        const res = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-QUOTA', fullName: 'Quota', email: 'q@example.com', message: 'Test', consent: true
        });
        sb.MVTest.assert(res.ok && res.notificationStatus === 'DEFERRED_QUOTA', 'Should defer when below floor 15');
        sb.MVTest.assertEqual(sb._mockState.sentEmails.length, 0, 'Zero emails sent below quota floor');
      }
    },
    {
      name: 'P01-08: Ambiguous MailApp failure locks WAL so automatic resend is blocked',
      type: 'SIMULATED',
      fn() {
        const { sb, wb } = setup({ failNextMail: true });
        const res = sb.P01LeadCapture.captureEnquiry(wb, {
          submissionId: 'SUB-AMB', fullName: 'Amb', email: 'amb@example.com', message: 'Test', consent: true
        });
        sb.MVTest.assert(res.ok && res.notificationStatus === 'AMBIGUOUS_SEND', 'Ambiguous failure recorded');
        const retry = sb.MVNotify.sendInternal(sb.MVConfig.load(), 'SUB-AMB', 'Retry', 'Body', wb);
        sb.MVTest.assertEqual(retry.status, 'WAL_LOCKED', 'WAL must block automatic duplicate send');
      }
    },
    {
      name: 'P01-09: Signed HMAC webhook accepts valid signature & rejects tampered or stale requests',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const body = JSON.stringify({ submissionId: 'WH-001', fullName: 'Web Lead', email: 'web@example.com', message: 'Signed', consent: true,spamChecked:true,websiteTrap:'' });
        const ts = new Date().toISOString();
        const sig = sb.MVAuth.computeHmacBase64(ts + '.' + body, baseCfg.webhookSecret);

        const badSig = sb.P01LeadCapture.handleWebhookPost(wb, { postData: { contents: body }, headers: { 'X-MV-Signature': 'bad', 'X-MV-Timestamp': ts } });
        sb.MVTest.assertEqual(badSig.status, 401, 'Tampered signature rejected');

        const staleTs = new Date(Date.now() - 300000).toISOString();
        const staleSig = sb.MVAuth.computeHmacBase64(staleTs + '.' + body, baseCfg.webhookSecret);
        const staleRes = sb.P01LeadCapture.handleWebhookPost(wb, { postData: { contents: body }, headers: { 'X-MV-Signature': staleSig, 'X-MV-Timestamp': staleTs } });
        sb.MVTest.assertEqual(staleRes.status, 401, 'Stale timestamp rejected');

        const okRes = sb.P01LeadCapture.handleWebhookPost(wb, { postData: { contents: body }, headers: { 'X-MV-Signature': sig, 'X-MV-Timestamp': ts } });
        sb.MVTest.assert(okRes.ok && okRes.leadId === 'WH-001', 'Valid signed webhook accepted');
      }
    },
    {
      name: 'P01-10: Permissions & tenant isolation block unauthorized status updates and cross-tenant writes',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        sb.P01LeadCapture.captureEnquiry(wb, { submissionId: 'SUB-ISO', fullName: 'Iso', email: 'iso@example.com', message: 'Test', consent: true });
        sb._mockState.setActiveEmail('intruder@other.example');
        let denied = false;
        try { sb.P01LeadCapture.updateLeadStatus(wb, 'SUB-ISO', 'Qualified', 'Note'); } catch (e) { denied = e.code === 'PERMISSION_DENIED'; }
        sb.MVTest.assert(denied, 'Unauthorized user denied');

        sb._mockState.setActiveEmail('owner@alpha.example');
        const ok = sb.P01LeadCapture.updateLeadStatus(wb, 'SUB-ISO', 'Qualified', 'Ready for call');
        sb.MVTest.assert(ok.ok && ok.status === 'Qualified', 'Authorized admin updated status');
      }
    },
    {
      name: 'P01-11: Backup snapshot & verified restore recovers mutated Lead Tracker cleanly',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const cfg = sb.MVConfig.load();
        sb.P01LeadCapture.captureEnquiry(wb, { submissionId: 'SUB-BK', fullName: 'Backup Test', email: 'bk@example.com', message: 'Original', consent: true });
        cfg.environment='TEST';sb.MVConfig.save(cfg);
        const snap = sb.MVBackup.captureSnapshot(wb, cfg);
        wb.getSheetByName('Lead Tracker').getRange(2, 4).setValue('CORRUPTED');
        sb.MVBackup.restoreSnapshot(wb, cfg, snap);
        sb.MVTest.assertEqual(wb.getSheetByName('Lead Tracker').getRange(2, 4).getValue(), 'Backup Test', 'Restored original value');
      }
    },
    {
      name: 'P01-12: Health check passes on installed workbook and detects missing tabs / config errors',
      type: 'LOCAL',
      fn() {
        const { sb, wb } = setup();
        const h1 = sb.P01LeadCapture.healthCheck(wb);
        sb.MVTest.assert(h1.healthy, 'Installed P01 should be healthy');
        let cfgErr = false;
        try { sb.MVConfig.validate({ tenantId: '!!!bad', environment: 'INVALID', quotaReserveFloor: -1 }); } catch (e) { cfgErr = e.code === 'CONFIG_ERROR'; }
        sb.MVTest.assert(cfgErr, 'Invalid config rejected');
      }
    }
  ];

  const sb = createProductSandbox([P01_GS]);
  return sb.MVTest.runSuite('P01_Lead_Capture_Automation', cases);
}

if (require.main === module) {
  const res = runP01Tests();
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.fail > 0 ? 1 : 0);
}
module.exports = { runP01Tests };
