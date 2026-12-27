/**
 * MVCore Module 12: Lightweight Assertion & Test Harness (GAS & Node compatible)
 */
var MVTest = (function () {
  function assert(cond, message) {
    if (!cond) throw new Error('Assertion failed: ' + (message || 'condition was falsy'));
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error((message || 'Values not equal') + ' | expected=' + JSON.stringify(expected) + ', actual=' + JSON.stringify(actual));
    }
  }

  function runSuite(suiteName, cases) {
    var results = [];
    var pass = 0;
    var fail = 0;
    for (var i = 0; i < cases.length; i++) {
      var c = cases[i];
      var started = Date.now();
      try {
        c.fn();
        pass++;
        results.push({ suite: suiteName, name: c.name, type: c.type || 'LOCAL', status: 'PASS', ms: Date.now() - started });
      } catch (err) {
        fail++;
        results.push({ suite: suiteName, name: c.name, type: c.type || 'LOCAL', status: 'FAIL', error: err.message, ms: Date.now() - started });
      }
    }
    return { suite: suiteName, total: cases.length, pass: pass, fail: fail, results: results };
  }

  return { assert: assert, assertEqual: assertEqual, runSuite: runSuite };
})();

if (typeof module !== 'undefined') module.exports = MVTest;
