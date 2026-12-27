#!/usr/bin/env node
/**
 * Methodvale Scaling CLI — Provision Isolated Client Deployment Bundle
 * Usage:
 *   node cli/provision-client.mjs --tenant <id> --client "<name>" --product <P01..P05> --manager <email> --out <dir>
 *
 * Assembles a self-contained, client-owned deployment package from a single shared
 * MVCore codebase + selected product template + isolated client configuration.
 */
'use strict';

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MASTER_ROOT = path.resolve(__dirname, '../..');

const PRODUCT_MAP = {
  P01: { dir: '01_Lead_Capture_Automation', entry: 'src/P01_LeadCapture.gs', version: '1.2.1', template: 'templates/P01_Lead_Capture_Template.xlsx' },
  P02: { dir: '02_Mini_CRM', entry: 'src/P02_MiniCRM.gs', version: '1.0.1', template: 'templates/P02_Mini_CRM_Template.xlsx' },
  P03: { dir: '03_Business_Reporting', entry: 'src/P03_BusinessReporting.gs', version: '1.0.1', template: 'templates/P03_Business_Reporting_Template.xlsx' },
  P04: { dir: '04_Customer_Onboarding', entry: 'src/P04_CustomerOnboarding.gs', version: '1.0.1', template: 'templates/P04_Customer_Onboarding_Template.xlsx' },
  P05: { dir: '05_Follow_Up_Management', entry: 'src/P05_FollowUpManagement.gs', version: '1.0.1', template: 'templates/P05_Follow_Up_Template.xlsx' }
};

export function provisionClient({ tenantId, clientName, productCode, managerEmail, outDir, environment = 'TEST' }) {
  if (!tenantId || !/^[a-z0-9][a-z0-9_-]{1,48}$/i.test(tenantId)) throw new Error('Invalid tenantId');
  const prod = PRODUCT_MAP[productCode];
  if (!prod) throw new Error('Unsupported productCode: ' + productCode);
  if (!managerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(managerEmail)) throw new Error('Invalid managerEmail');

  if(environment!=='TEST') throw new Error('Provisioning is TEST only');
  const target = path.resolve(outDir, tenantId);
  if(fs.existsSync(target)) throw new Error('Tenant bundle already exists');
  const srcOut = path.join(target, 'apps-script');
  fs.mkdirSync(srcOut, { recursive: true, mode:0o700 });

  // Copy shared MVCore modules (01-11)
  const coreDir = path.join(MASTER_ROOT, '06_Shared_Engineering/modules');
  const coreFiles = fs.readdirSync(coreDir).filter(f => f.endsWith('.gs') && !f.startsWith('12_')).sort();
  for (const f of coreFiles) {
    fs.copyFileSync(path.join(coreDir, f), path.join(srcOut, f));
  }

  // Copy product entry .gs and manifest
  const prodEntrySrc = path.join(MASTER_ROOT, prod.dir, prod.entry);
  fs.copyFileSync(prodEntrySrc, path.join(srcOut, path.basename(prodEntrySrc)));
  fs.copyFileSync(
    path.join(MASTER_ROOT, '01_Lead_Capture_Automation/src/appsscript.json'),
    path.join(srcOut, 'appsscript.json')
  );

  // Copy workbook template
  const tplSrc = path.join(MASTER_ROOT, prod.dir, prod.template);
  fs.copyFileSync(tplSrc, path.join(target, path.basename(tplSrc)));

  // Generate isolated client configuration (no shared secrets across tenants)
  const config = {
    tenantId,
    clientName: clientName || tenantId,
    productCode,
    version: prod.version,
    environment,
    timezone: 'UTC',
    managerEmail,
    allowedAdmins: [managerEmail],
    quotaReserveFloor: 15,
    webhookSecret: crypto.randomBytes(32).toString('hex'),
    enableExternalAutoSend: false,
    provisionedAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(target, 'client.config.json'), JSON.stringify(config, null, 2),{mode:0o600});

  // Generate release metadata + file checksums
  const files = [];
  for (const f of fs.readdirSync(srcOut).sort()) {
    const buf = fs.readFileSync(path.join(srcOut, f));
    files.push({ file: 'apps-script/' + f, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
  }
  const releaseMeta = { tenantId, productCode, version: prod.version, provisionedAt: config.provisionedAt, files };
  fs.writeFileSync(path.join(target, 'release.json'), JSON.stringify(releaseMeta, null, 2));

  return { ok: true, target, releaseMeta };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const get = (flag, def = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };
  const res = provisionClient({
    tenantId: get('--tenant'),
    clientName: get('--client'),
    productCode: get('--product', 'P01'),
    managerEmail: get('--manager'),
    outDir: get('--out', './provisioned_clients'),
    environment: get('--env', 'TEST')
  });
  console.log(JSON.stringify(res, null, 2));
}
