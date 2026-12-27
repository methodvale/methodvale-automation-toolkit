#!/usr/bin/env node
/**
 * Methodvale Fleet Manager CLI — 10-Client Multi-Tenant Scaling Operations
 * Provides:
 * - provisionFleetBatch(clients, outDir): provisions N isolated clients from canonical MVCore
 * - auditFleetDrift(fleetDir): verifies SHA-256 of every deployed file across all clients
 * - upgradeFleet(fleetDir, productCode, newVersion): rolling upgrade with automatic rollback on failure
 * - generateClaspTemplate(clientDir): emits client-ready .clasp.json.template
 */
'use strict';

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { provisionClient } from './provision-client.mjs';
import { upgradeClient, rollbackClient } from './upgrade-rollback.mjs';

export function generateClaspTemplate(clientDir, tenantId) {
  const claspTpl = {
    scriptId: 'REPLACE_WITH_CLIENT_APPS_SCRIPT_ID',
    rootDir: './apps-script',
    _note: `Client-owned Apps Script deployment target for ${tenantId}. Authorize clasp under the CLIENT Google account.`
  };
  fs.writeFileSync(path.join(clientDir, '.clasp.json.template'), JSON.stringify(claspTpl, null, 2));
}

export function provisionFleetBatch(clients, outDir) {
  const provisioned = [];
  const seenTenants = new Set();
  const seenSecrets = new Set();

  for (const c of clients) {
    if (seenTenants.has(c.tenantId)) {
      throw new Error('Duplicate tenantId in fleet batch: ' + c.tenantId);
    }
    seenTenants.add(c.tenantId);
    const res = provisionClient({
      tenantId: c.tenantId,
      clientName: c.clientName,
      productCode: c.productCode,
      managerEmail: c.managerEmail,
      outDir,
      environment: c.environment || 'TEST'
    });
    generateClaspTemplate(res.target, c.tenantId);

    const cfg = JSON.parse(fs.readFileSync(path.join(res.target, 'client.config.json'), 'utf8'));
    if (seenSecrets.has(cfg.webhookSecret)) {
      throw new Error('Secret collision detected across tenants');
    }
    seenSecrets.add(cfg.webhookSecret);
    provisioned.push({ tenantId: c.tenantId, productCode: c.productCode, version: cfg.version, target: res.target });
  }
  return { ok: true, count: provisioned.length, provisioned };
}

export function auditFleetDrift(fleetDir) {
  const entries = fs.readdirSync(fleetDir, { withFileTypes: true }).filter(d => d.isDirectory());
  const report = [];
  let driftedCount = 0;

  for (const d of entries) {
    const clientDir = path.join(fleetDir, d.name);
    const relPath = path.join(clientDir, 'release.json');
    if (!fs.existsSync(relPath)) continue;
    const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'));
    const mismatches = [];

    for (const item of rel.files || []) {
      const fullPath = path.join(clientDir, item.file);
      if (!fs.existsSync(fullPath)) {
        mismatches.push({ file: item.file, reason: 'MISSING_FILE' });
        continue;
      }
      const actual = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
      if (actual !== item.sha256) {
        mismatches.push({ file: item.file, reason: 'CHECKSUM_MISMATCH', expected: item.sha256, actual });
      }
    }
    const clean = mismatches.length === 0;
    if (!clean) driftedCount++;
    report.push({ tenantId: rel.tenantId, productCode: rel.productCode, version: rel.version, clean, mismatches });
  }

  return { ok: driftedCount === 0, totalAudited: report.length, driftedCount, clients: report };
}

export function upgradeFleet(fleetDir, productCode, newVersion, verifyFn) {
  const entries = fs.readdirSync(fleetDir, { withFileTypes: true }).filter(d => d.isDirectory());
  const upgraded = [];
  const rolledBack = [];

  for (const d of entries) {
    const clientDir = path.join(fleetDir, d.name);
    const relPath = path.join(clientDir, 'release.json');
    if (!fs.existsSync(relPath)) continue;
    const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'));
    if (productCode && rel.productCode !== productCode) continue;

    upgradeClient(clientDir, newVersion);
    const verified = verifyFn ? verifyFn(clientDir, rel.tenantId) : true;
    if (!verified) {
      const rb = rollbackClient(clientDir);
      rolledBack.push({ tenantId: rel.tenantId, restoredVersion: rb.restoredVersion });
    } else {
      upgraded.push({ tenantId: rel.tenantId, version: newVersion });
    }
  }
  return { ok: rolledBack.length === 0, upgraded, rolledBack };
}
