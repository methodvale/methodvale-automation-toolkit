/**
 * Loads MVCore .gs modules plus any product .gs files into an isolated Node vm context
 * backed by MockGAS.js for deterministic local automated testing.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createMockEnv } = require('./MockGAS');

const MODULES_DIR = path.resolve(__dirname, '../modules');

function createProductSandbox(productGsFiles = [], mockOptions = {}) {
  const env = createMockEnv(mockOptions);
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    SpreadsheetApp: env.SpreadsheetApp,
    PropertiesService: env.PropertiesService,
    LockService: env.LockService,
    MailApp: env.MailApp,
    ScriptApp: env.ScriptApp,
    Session: env.Session,
    Utilities: env.Utilities,
    ContentService: env.ContentService,
    _mockState: env._state
  };
  vm.createContext(sandbox);

  const coreFiles = fs.readdirSync(MODULES_DIR)
    .filter((f) => f.endsWith('.gs'))
    .sort()
    .map((f) => path.join(MODULES_DIR, f));

  for (const filePath of coreFiles.concat(productGsFiles)) {
    const code = fs.readFileSync(filePath, 'utf8');
    vm.runInContext(code, sandbox, { filename: filePath });
  }
  return sandbox;
}

module.exports = { createProductSandbox };
