/**
 * Methodvale Shared Engineering — Mock Google Apps Script Runtime (Node.js)
 * Enables local deterministic testing of all .gs modules (P01–P05 & MVCore)
 * with simulated SpreadsheetApp, MailApp, PropertiesService, LockService,
 * ScriptApp, Utilities, and Session.
 *
 * Clearly labeled: SIMULATED / LOCAL TEST RUNTIME — NOT LIVE GOOGLE WORKSPACE.
 */
'use strict';

const crypto = require('crypto');

class MockRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowArr = [];
      const srcRow = this.sheet._rows[this.row - 1 + r] || [];
      for (let c = 0; c < this.numCols; c++) {
        rowArr.push(srcRow[this.col - 1 + c] !== undefined ? srcRow[this.col - 1 + c] : '');
      }
      out.push(rowArr);
    }
    return out;
  }

  getValue() {
    return this.getValues()[0][0];
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const targetRowIdx = this.row - 1 + r;
      while (this.sheet._rows.length <= targetRowIdx) this.sheet._rows.push([]);
      for (let c = 0; c < values[r].length; c++) {
        this.sheet._rows[targetRowIdx][this.col - 1 + c] = values[r][c];
      }
    }
    return this;
  }

  setValue(value) {
    return this.setValues([[value]]);
  }

  setFontWeight() { return this; }
  setBackground() { return this; }
  setDataValidation() { return this; }
}

class MockSheet {
  constructor(name) {
    this._name = name;
    this._rows = [];
    this._frozenRows = 0;
  }

  getName() { return this._name; }
  getLastRow() { return this._rows.length; }
  getLastColumn() {
    return this._rows.reduce((m, r) => Math.max(m, r.length), 0);
  }
  getDataRange() {
    const lr = Math.max(1, this.getLastRow());
    const lc = Math.max(1, this.getLastColumn());
    return new MockRange(this, 1, 1, lr, lc);
  }
  getRange(row, col, numRows = 1, numCols = 1) {
    return new MockRange(this, row, col, numRows, numCols);
  }
  appendRow(rowValues) {
    this._rows.push(rowValues.slice());
    return this;
  }
  clearContents() {
    this._rows = [];
    return this;
  }
  setFrozenRows(n) {
    this._frozenRows = n;
    return this;
  }
  deleteRow(rowNum) {
    this._rows.splice(rowNum - 1, 1);
    return this;
  }
}

class MockSpreadsheet {
  constructor(id, name = 'Mock Workbook') {
    this._id = id;
    this._name = name;
    this._sheets = new Map();
  }
  getId() { return this._id; }
  getName() { return this._name; }
  getSheetByName(name) { return this._sheets.get(name) || null; }
  insertSheet(name) {
    if (this._sheets.has(name)) throw new Error('Sheet already exists: ' + name);
    const s = new MockSheet(name);
    this._sheets.set(name, s);
    return s;
  }
  getSheets() { return Array.from(this._sheets.values()); }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this._id + '/edit'; }
}

function createMockEnv(options = {}) {
  const workbooks = new Map();
  const defaultWb = new MockSpreadsheet(options.spreadsheetId || 'mock-wb-001', options.workbookName || 'Client Workbook');
  workbooks.set(defaultWb.getId(), defaultWb);
  let activeWb = defaultWb;

  const props = Object.assign({}, options.scriptProperties || {});
  const sentEmails = [];
  const triggers = [];
  let remainingQuota = options.remainingQuota !== undefined ? options.remainingQuota : 100;
  let forceLockBusy = Boolean(options.forceLockBusy);
  let failNextMail = Boolean(options.failNextMail);
  let failNextSheetWrite = Boolean(options.failNextSheetWrite);
  let activeEmail = options.activeEmail || 'owner@client-example.com';

  const lockObj = {
    _locked: false,
    tryLock(ms) {
      if (forceLockBusy || this._locked) return false;
      this._locked = true;
      return true;
    },
    releaseLock() {
      this._locked = false;
    }
  };

  const env = {
    _state: {
      workbooks,
      props,
      sentEmails,
      triggers,
      setActiveWorkbook(wb) { activeWb = wb; },
      createWorkbook(id, name) {
        const wb = new MockSpreadsheet(id, name);
        workbooks.set(id, wb);
        return wb;
      },
      setQuota(n) { remainingQuota = n; },
      setLockBusy(b) { forceLockBusy = b; },
      setFailNextMail(b) { failNextMail = b; },
      setFailNextSheetWrite(b) { failNextSheetWrite = b; },
      setActiveEmail(e) { activeEmail = e; }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet() { return activeWb; },
      openById(id) {
        if (!workbooks.has(id)) throw new Error('Workbook not found: ' + id);
        return workbooks.get(id);
      },
      flush() {
        if (failNextSheetWrite) {
          failNextSheetWrite = false;
          throw new Error('SIMULATED_SHEET_FLUSH_FAILURE');
        }
      }
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(k) { return Object.prototype.hasOwnProperty.call(props, k) ? String(props[k]) : null; },
          setProperty(k, v) { props[k] = String(v); },
          deleteProperty(k) { delete props[k]; },
          getProperties() { return Object.assign({}, props); }
        };
      }
    },
    LockService: {
      getScriptLock() { return lockObj; }
    },
    MailApp: {
      getRemainingDailyQuota() { return remainingQuota; },
      sendEmail(params) {
        if (remainingQuota <= 0) throw new Error('Service invoked too many times for one day: email.');
        if (failNextMail) {
          failNextMail = false;
          throw new Error('SIMULATED_MAILAPP_AMBIGUOUS_ERROR');
        }
        remainingQuota -= 1;
        sentEmails.push({
          to: params.to,
          subject: params.subject,
          body: params.body,
          timestamp: new Date().toISOString()
        });
      }
    },
    ScriptApp: {
      getProjectTriggers() { return triggers.slice(); },
      deleteTrigger(t) {
        const idx = triggers.indexOf(t);
        if (idx >= 0) triggers.splice(idx, 1);
      },
      newTrigger(fnName) {
        return {
          timeBased() {
            return {
              everyMinutes(m) {
                return {
                  create() {
                    const t = { getHandlerFunction: () => fnName, intervalMinutes: m };
                    triggers.push(t);
                    return t;
                  }
                };
              },
              everyDays(d) {
                return {
                  atHour(h) {
                    return {
                      create() {
                        const t = { getHandlerFunction: () => fnName, intervalDays: d, hour: h };
                        triggers.push(t);
                        return t;
                      }
                    };
                  }
                };
              }
            };
          }
        };
      }
    },
    Session: {
      getActiveUser() { return { getEmail: () => activeEmail }; },
      getEffectiveUser() { return { getEmail: () => activeEmail }; }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest(alg, input) {
        return Array.from(crypto.createHash('sha256').update(String(input), 'utf8').digest());
      },
      computeHmacSha256Signature(value, key) {
        return Array.from(crypto.createHmac('sha256', String(key)).update(String(value), 'utf8').digest());
      },
      base64Encode(bytes) {
        return Buffer.from(bytes).toString('base64');
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(str) {
        return {
          _text: str,
          _mime: 'text/plain',
          setMimeType(m) { this._mime = m; return this; },
          getContent() { return this._text; }
        };
      }
    }
  };

  return env;
}

module.exports = { createMockEnv, MockSpreadsheet, MockSheet };
