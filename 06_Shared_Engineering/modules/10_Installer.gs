/**
 * MVCore Module 10: Idempotent Installer & Trigger Provisioner
 */
var MVInstaller = (function () {
  function ensureTabs(wb, tabDefinitions) {
    var created = [];
    for (var i = 0; i < tabDefinitions.length; i++) {
      var def = tabDefinitions[i];
      var sh = wb.getSheetByName(def.name);
      if (!sh) {
        sh = wb.insertSheet(def.name);
        sh.appendRow(def.headers);
        sh.setFrozenRows(1);
        created.push(def.name);
      } else if (sh.getLastRow() === 0) {
        sh.appendRow(def.headers);
        sh.setFrozenRows(1);
      }
    }
    return { created: created };
  }

  function ensureTrigger(handlerFunctionName, everyMinutes) {
    if (typeof ScriptApp === 'undefined') return { ok: false, reason: 'NO_SCRIPTAPP' };
    var existing = ScriptApp.getProjectTriggers();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].getHandlerFunction() === handlerFunctionName) {
        return { ok: true, created: false, handler: handlerFunctionName };
      }
    }
    ScriptApp.newTrigger(handlerFunctionName).timeBased().everyMinutes(everyMinutes || 5).create();
    return { ok: true, created: true, handler: handlerFunctionName };
  }

  function installProduct(wb, cfg, tabDefinitions, triggerHandler) {
    var prior = MVConfig.load();
    var validated = MVConfig.validate(Object.assign({},prior,cfg,{workbookId:wb.getId()}));
    if (prior.workbookId) {
      MVAuth.requireAdmin(prior);
      if (prior.workbookId !== wb.getId() || prior.tenantId !== validated.tenantId || prior.productCode !== validated.productCode) throw MVErrors.create('PERMISSION_DENIED','Cannot rebind installed tenant');
    }
    var definitions = tabDefinitions.concat([{name:MVDedupe.LEDGER_TAB,headers:MVDedupe.LEDGER_HEADERS},{name:MVAudit.AUDIT_TAB,headers:MVAudit.AUDIT_HEADERS}]);
    definitions.forEach(function(d){
      var sh=wb.getSheetByName(d.name);
      if(sh && sh.getLastRow() && JSON.stringify(sh.getRange(1,1,1,d.headers.length).getValues()[0])!==JSON.stringify(d.headers)) throw MVErrors.create('CONFIG_ERROR','Header mismatch: '+d.name);
    });
    var tabs = ensureTabs(wb, tabDefinitions.concat([
      { name: MVDedupe.LEDGER_TAB, headers: MVDedupe.LEDGER_HEADERS },
      { name: MVAudit.AUDIT_TAB, headers: MVAudit.AUDIT_HEADERS }
    ]));
    var trigger = triggerHandler ? ensureTrigger(triggerHandler, 5) : { ok: true, created: false };
    MVConfig.save(validated);
    MVAudit.log(validated, 'INFO', 'MVInstaller', 'PRODUCT_INSTALLED', {
      productCode: validated.productCode,
      version: validated.version,
      createdTabs: tabs.created.length
    }, wb);
    return { ok: true, config: validated, createdTabs: tabs.created, trigger: trigger };
  }

  return { ensureTabs: ensureTabs, ensureTrigger: ensureTrigger, installProduct: installProduct };
})();

if (typeof module !== 'undefined') module.exports = MVInstaller;
