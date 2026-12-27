/**
 * MVCore Module 07: Permissions, Tenant Isolation & HMAC Webhook Verification
 */
var MVAuth = (function () {
  function getActorEmail() {
    if (typeof Session !== 'undefined' && Session.getActiveUser) {
      return (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    }
    return '';
  }

  function requireAdmin(cfg, actorEmailOverride) {
    var actor = (actorEmailOverride || getActorEmail() || '').trim().toLowerCase();
    var allowed = (cfg.allowedAdmins || []).map(function (e) { return String(e).trim().toLowerCase(); });
    if (cfg.managerEmail) allowed.push(String(cfg.managerEmail).trim().toLowerCase());
    if (!actor || allowed.indexOf(actor) === -1) {
      throw MVErrors.create('PERMISSION_DENIED', 'Actor is not authorized for administrative action.');
    }
    return { authorized: true, actor: actor };
  }

  function assertTenantIsolation(cfg, recordTenantId) {
    if (!recordTenantId || String(recordTenantId) !== String(cfg.tenantId)) {
      throw MVErrors.create('PERMISSION_DENIED', 'Cross-tenant access denied.');
    }
    return true;
  }

  function computeHmacBase64(payloadStr, secret) {
    var sigBytes = Utilities.computeHmacSha256Signature(String(payloadStr), String(secret));
    return Utilities.base64Encode(sigBytes);
  }

  function constantTimeEquals(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  function verifyWebhookSignature(rawBody, signatureHeader, timestampIso, secret, maxSkewSeconds) {
    if (typeof secret!=='string' || secret.length<32 || /REPLACE_WITH/i.test(secret)) return { ok: false, reason: 'MISSING_WEBHOOK_SECRET' };
    if (!signatureHeader || !timestampIso) return { ok: false, reason: 'MISSING_SIGNATURE_OR_TIMESTAMP' };
    var tsMs = new Date(timestampIso).getTime();
    if (isNaN(tsMs)) return { ok: false, reason: 'INVALID_TIMESTAMP' };
    var skew = Math.abs(Date.now() - tsMs) / 1000;
    if (skew > (maxSkewSeconds || 120)) return { ok: false, reason: 'STALE_TIMESTAMP' };

    var expected = computeHmacBase64(timestampIso + '.' + rawBody, secret);
    if (!constantTimeEquals(expected, String(signatureHeader).trim())) {
      return { ok: false, reason: 'INVALID_SIGNATURE' };
    }
    return { ok: true };
  }

  function serialized(fn){
    return function(){
      var args=arguments,lock=LockService.getScriptLock();
      if(!lock.tryLock(5000)) return {ok:false,code:'LOCK_CONTENTION',retryable:true};
      try{return fn.apply(null,args);} finally {try{SpreadsheetApp.flush();}finally{lock.releaseLock();}}
    };
  }
  return { serialized:serialized,
    getActorEmail: getActorEmail,
    requireAdmin: requireAdmin,
    assertTenantIsolation: assertTenantIsolation,
    computeHmacBase64: computeHmacBase64,
    verifyWebhookSignature: verifyWebhookSignature
  };
})();

if (typeof module !== 'undefined') module.exports = MVAuth;
