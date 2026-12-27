#!/usr/bin/env node
/**
 * Methodvale Scaling CLI — Upgrade & Rollback Manager
 * Safely upgrades a provisioned client bundle to a new release version while
 * archiving a pre-upgrade snapshot in `.rollback/<timestamp>/` and supports
 * one-command restoration back to the previous release.
 */
'use strict';

import fs from 'fs';
import path from 'path';

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

export function upgradeClient(clientDir, newVersion) {
  const relPath = path.join(clientDir, 'release.json');
  const cfgPath = path.join(clientDir, 'client.config.json');
  if (!fs.existsSync(relPath) || !fs.existsSync(cfgPath)) {
    throw new Error('Not a valid provisioned client directory: ' + clientDir);
  }
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

  const backupId = 'pre-' + rel.version + '-' + Date.now();
  const backupDir = path.join(clientDir, '.rollback', backupId);
  copyDir(path.join(clientDir, 'apps-script'), path.join(backupDir, 'apps-script'));
  fs.copyFileSync(relPath, path.join(backupDir, 'release.json'));
  fs.copyFileSync(cfgPath, path.join(backupDir, 'client.config.json'));

  const prevVersion = rel.version;
  rel.previousVersion = prevVersion;
  rel.version = newVersion;
  rel.upgradedAt = new Date().toISOString();
  rel.lastBackupId = backupId;
  cfg.version = newVersion;

  fs.writeFileSync(relPath, JSON.stringify(rel, null, 2));
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  return { ok: true, previousVersion: prevVersion, version: newVersion, backupId };
}

export function rollbackClient(clientDir) {
  const relPath = path.join(clientDir, 'release.json');
  const rel = JSON.parse(fs.readFileSync(relPath, 'utf8'));
  if (!rel.lastBackupId) throw new Error('No rollback snapshot recorded in release.json');
  const backupDir = path.join(clientDir, '.rollback', rel.lastBackupId);
  if (!fs.existsSync(backupDir)) throw new Error('Rollback snapshot missing: ' + backupDir);

  copyDir(path.join(backupDir, 'apps-script'), path.join(clientDir, 'apps-script'));
  fs.copyFileSync(path.join(backupDir, 'release.json'), relPath);
  fs.copyFileSync(path.join(backupDir, 'client.config.json'), path.join(clientDir, 'client.config.json'));
  const restored = JSON.parse(fs.readFileSync(relPath, 'utf8'));
  return { ok: true, restoredVersion: restored.version, restoredFrom: rel.lastBackupId };
}
