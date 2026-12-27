/**
 * MVCore Module 11: Preflight Health Checks
 */
var MVHealth = (function () {
  function run(wb, cfg, requiredTabs) {
    var checks = [];
    var healthy = true;

    try {
      MVConfig.validate(cfg);
      checks.push({ name: 'config_valid', ok: true });
    } catch (e) {
      healthy = false;
      checks.push({ name: 'config_valid', ok: false, error: e.message });
    }

    var missingTabs = [];
    for (var i = 0; i < (requiredTabs || []).length; i++) {
      if (!wb.getSheetByName(requiredTabs[i])) missingTabs.push(requiredTabs[i]);
    }
    var tabsOk = missingTabs.length === 0;
    if (!tabsOk) healthy = false;
    checks.push({ name: 'required_tabs', ok: tabsOk, missing: missingTabs });

    var quota = MVNotify.checkQuota(cfg);
    if (!quota.ok) healthy = false;
    checks.push({ name: 'mail_quota_above_reserve', ok: quota.ok, remaining: quota.remaining, floor: quota.floor });

    var triggers = (typeof ScriptApp !== 'undefined') ? ScriptApp.getProjectTriggers().length : 0;
    var triggerOk=cfg.productCode!=='P01'||(typeof ScriptApp!=='undefined'&&ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='p01ScheduledHealthCheck';}).length===1);
    if(!triggerOk)healthy=false;
    checks.push({name:'triggers_registered',ok:triggerOk,count:triggers});

    return {
      healthy: healthy,
      tenantId: cfg.tenantId,
      productCode: cfg.productCode,
      version: cfg.version,
      checkedAt: new Date().toISOString(),
      checks: checks
    };
  }

  return { run: run };
})();

if (typeof module !== 'undefined') module.exports = MVHealth;
