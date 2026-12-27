/**
 * MVCore Module 01: Configuration Manager
 * Loads, validates, and isolates per-client configuration from ScriptProperties
 * and/or a Config tab. Enforces tenantId and explicit environment separation
 * (TEST | STAGING | PROD). Defaults safely to TEST mode.
 */
var MVConfig = (function () {
  var VALID_ENVS = ['TEST', 'STAGING', 'PROD'];

  function load(overrides) {
    var raw = {};
    if (typeof PropertiesService !== 'undefined') {
      var propStr = PropertiesService.getScriptProperties().getProperty('MV_CLIENT_CONFIG');
      if (propStr) {
        try {
          raw = JSON.parse(propStr);
        } catch (e) {
          throw MVErrors.create('CONFIG_ERROR', 'Malformed MV_CLIENT_CONFIG JSON in ScriptProperties.', { cause: String(e) });
        }
      }
    }
    if (raw.workbookId && overrides) Object.keys(overrides).forEach(function(k){
      if (JSON.stringify(raw[k]) !== JSON.stringify(overrides[k])) throw MVErrors.create('PERMISSION_DENIED','Installed configuration cannot be overridden.');
    });
    var merged = Object.assign({
      tenantId: 'default-tenant',
      clientName: 'Client Organization',
      productCode: 'P01',
      version: '1.2.1',
      environment: 'TEST',
      timezone: 'UTC',
      managerEmail: '',
      allowedAdmins: [],
      quotaReserveFloor: 15,
      webhookSecret: '',
      enableExternalAutoSend: false,
      enableInternalSend: false,
      alertCooldownMinutes: 15,
      dedupeWindowSeconds: 60
    }, raw, overrides || {});

    return validate(merged);
  }

  function validate(cfg) {
    if (!cfg || typeof cfg !== 'object') {
      throw MVErrors.create('CONFIG_ERROR', 'Configuration must be an object.');
    }
    if (!cfg.tenantId || !/^[a-z0-9][a-z0-9_-]{1,48}$/i.test(String(cfg.tenantId))) {
      throw MVErrors.create('CONFIG_ERROR', 'Invalid or missing tenantId.');
    }
    if (VALID_ENVS.indexOf(cfg.environment) === -1) {
      throw MVErrors.create('CONFIG_ERROR', 'Invalid environment: ' + cfg.environment);
    }
    if (typeof cfg.quotaReserveFloor !== 'number' || cfg.quotaReserveFloor < 0 || cfg.quotaReserveFloor > 1000) {
      throw MVErrors.create('CONFIG_ERROR', 'quotaReserveFloor must be a number between 0 and 1000.');
    }
    if (!Array.isArray(cfg.allowedAdmins) || cfg.allowedAdmins.some(function(e){return !MVValidator.isValidEmail(e);})) throw MVErrors.create('CONFIG_ERROR','Invalid administrators');
    if (cfg.managerEmail && !MVValidator.isValidEmail(cfg.managerEmail)) {
      throw MVErrors.create('CONFIG_ERROR', 'Invalid managerEmail in configuration.');
    }
    return cfg;
  }

  function save(cfg) {
    var validated = validate(cfg);
    if (typeof PropertiesService !== 'undefined') {
      PropertiesService.getScriptProperties().setProperty('MV_CLIENT_CONFIG', JSON.stringify(validated));
    }
    return validated;
  }

  function assertWorkbook(wb,cfg) {
    if (!wb || !cfg.workbookId || wb.getId() !== cfg.workbookId) throw MVErrors.create('PERMISSION_DENIED','Workbook binding mismatch');
  }
  return { assertWorkbook: assertWorkbook, load: load, validate: validate, save: save, VALID_ENVS: VALID_ENVS };
})();

if (typeof module !== 'undefined') module.exports = MVConfig;
