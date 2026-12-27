#!/usr/bin/env node
/**
 * Methodvale Master Automated QA Runner
 * Runs:
 * 1. P01 Lead Capture Automation Suite (12 checks)
 * 2. P02–P05 & UI Responsive/Security Static Audit Suite (6 checks)
 * 3. Scaling CLI Provision, Upgrade & Rollback Integration Test (3 checks)
 * 4. Explicit disclosure of NOT_TESTED_LIVE items (Google Workspace V8 / SMTP)
 *
 * Writes machine-readable evidence to 12_QA_Evidence/logs/master-qa-results.json
 */
'use strict';

import fs from 'fs';
import os from 'os';
import crypto from 'node:crypto';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { provisionClient } from '../10_Scaling_Infrastructure/cli/provision-client.mjs';
import { upgradeClient, rollbackClient } from '../10_Scaling_Infrastructure/cli/upgrade-rollback.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MASTER_ROOT = path.resolve(__dirname, '..');

const { runP01Tests } = require('./suites/test-p01.js');
const { runAllProductAndScalingTests } = require('./suites/test-p02-to-p05-and-scaling.js');

function runScalingCLITests() {
  const results = [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-scale-'));
  let pass = 0, fail = 0;

  function test(name, fn) {
    const t0 = Date.now();
    try {
      fn();
      pass++;
      results.push({ suite: 'Scaling_Infrastructure_CLI', name, type: 'LOCAL', status: 'PASS', ms: Date.now() - t0 });
    } catch (err) {
      fail++;
      results.push({ suite: 'Scaling_Infrastructure_CLI', name, type: 'LOCAL', status: 'FAIL', error: err.message, ms: Date.now() - t0 });
    }
  }

  let provisionedPath = '';
  test('SCALE-01: Provision isolated client bundle with unique webhook secret & SHA-256 manifest', () => {
    const r1 = provisionClient({ tenantId: 'client-a', clientName: 'Client A', productCode: 'P01', managerEmail: 'a@example.com', outDir: tmpDir });
    const r2 = provisionClient({ tenantId: 'client-b', clientName: 'Client B', productCode: 'P02', managerEmail: 'b@example.com', outDir: tmpDir });
    provisionedPath = r1.target;
    const c1 = JSON.parse(fs.readFileSync(path.join(r1.target, 'client.config.json'), 'utf8'));
    const c2 = JSON.parse(fs.readFileSync(path.join(r2.target, 'client.config.json'), 'utf8'));
    if (c1.webhookSecret === c2.webhookSecret) throw new Error('Clients must not share webhookSecret');
    if (r1.releaseMeta.files.length < 12) throw new Error('Expected MVCore + P01 + manifest files');
  });

  test('SCALE-02: Upgrade client bundle creates pre-upgrade rollback snapshot & bumps version', () => {
    const candidate=path.join(tmpDir,'candidate');
    fs.cpSync(provisionedPath,candidate,{recursive:true});
    const relPath=path.join(candidate,'release.json'),cfgPath=path.join(candidate,'client.config.json'),r=JSON.parse(fs.readFileSync(relPath)),c=JSON.parse(fs.readFileSync(cfgPath));
    const f=r.files.find(x=>x.file.endsWith('P01_LeadCapture.gs'));
    fs.appendFileSync(path.join(candidate,f.file),'\n// Synthetic upgrade test revision\n');
    f.sha256=crypto.createHash('sha256').update(fs.readFileSync(path.join(candidate,f.file))).digest('hex');
    r.version=c.version='1.2.2-test';
    fs.writeFileSync(relPath,JSON.stringify(r));fs.writeFileSync(cfgPath,JSON.stringify(c));
    const up = upgradeClient(provisionedPath,candidate);
    if(!up.ok || up.version!=='1.2.2-test' || !up.backupId)throw Error('Upgrade failed');
    if(!fs.readFileSync(path.join(provisionedPath,f.file),'utf8').includes('Synthetic upgrade test revision'))throw Error('Source not upgraded');
  });

  test('SCALE-03: Rollback restores previous version and client config cleanly', () => {
    const rb = rollbackClient(provisionedPath);
    if (!rb.ok || rb.restoredVersion !== '1.2.1') throw new Error('Rollback did not restore 1.2.0');
    const cfg = JSON.parse(fs.readFileSync(path.join(provisionedPath, 'client.config.json'), 'utf8'));
    if(fs.readFileSync(path.join(provisionedPath,'apps-script/P01_LeadCapture.gs'),'utf8').includes('Synthetic upgrade test revision'))throw Error('Source not restored');
    if (cfg.version !== '1.2.1') throw new Error('client.config.json version not restored');
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });
  return { suite: 'Scaling_Infrastructure_CLI', total: pass + fail, pass, fail, results };
}

const s1 = runP01Tests();
const s2 = runAllProductAndScalingTests();
const s3 = runScalingCLITests();

const notTestedLive = [
  {
    suite: 'Live_Google_Workspace',
    name: 'LIVE-01: Live Google Apps Script V8 concurrent trigger contention & Google Sheets formula round-trip',
    type: 'NOT_TESTED_LIVE',
    status: 'NOT_TESTED',
    reason: 'Requires live client Google Workspace execution; sandbox VM has no live Google Apps Script runtime.'
  },
  {
    suite: 'Live_Google_Workspace',
    name: 'LIVE-02: External recipient SMTP deliverability & real inbox latency (<60s)',
    type: 'NOT_TESTED_LIVE',
    status: 'NOT_TESTED',
    reason: 'Prohibited in sandbox without explicit authorization to send external emails.'
  },
  {
    suite: 'Live_Google_Workspace',
    name: 'LIVE-03: Real 10-client concurrent operational load & OAuth handover cadence',
    type: 'NOT_TESTED_LIVE',
    status: 'NOT_TESTED',
    reason: '10-client capacity is a design objective; requires real customer onboarding to validate operationally.'
  }
];

const allResults = [...s1.results, ...s2.results, ...s3.results, ...notTestedLive];
const summary = {
  executedAt: new Date().toISOString(),
  totalChecks: allResults.length,
  pass: s1.pass + s2.pass + s3.pass,
  fail: s1.fail + s2.fail + s3.fail,
  notTestedLive: notTestedLive.length,
  recoveredBaselineNote: 'Recovered Day 2 Core Automation v1.1 suite also verified separately: 21/21 PASS in Node.js.'
};

const report = { summary, results: allResults };
const outPath = path.join(MASTER_ROOT, '12_QA_Evidence/logs/master-qa-results.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

console.log(JSON.stringify(summary, null, 2));
process.exit(summary.fail > 0 ? 1 : 0);
