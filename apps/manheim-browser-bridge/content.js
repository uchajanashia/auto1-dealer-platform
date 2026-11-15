(() => {
  const ORIGIN = 'http://127.0.0.1:5174';
  if (location.origin !== ORIGIN || window.top !== window) return;
  let pending = null;
  const allowedErrors = new Set(['BROWSER_RECONNECT_UNAVAILABLE', 'BROWSER_RECONNECT_INVALID', 'BROWSER_RECONNECT_BUSY',
    'AUTH_REQUIRED', 'PERMISSION_DENIED', 'RATE_LIMITED', 'UPSTREAM_UNAVAILABLE', 'INVALID_RESPONSE', 'ENDPOINT_UNCONFIGURED',
    'CONFIGURATION_REQUIRED', 'INVALID_TOKEN', 'SYNC_BUSY', 'CONNECTOR_UNAVAILABLE', 'BRIDGE_UNAVAILABLE', 'BRIDGE_TIMEOUT',
    'BRIDGE_NO_API_REQUEST', 'BRIDGE_AUTH_NOT_EXPOSED', 'BRIDGE_PERMISSION_REQUIRED', 'BRIDGE_PROPERTY_UNAVAILABLE', 'BRIDGE_CANCELLED', 'SESSION_EXPIRED']);
  const status = (state, requestId, code) => window.postMessage({type: 'AUTO1_MANHEIM_BRIDGE_STATUS', state,
    ...(requestId ? {requestId} : {}), ...(code ? {code: allowedErrors.has(code) ? code : 'BRIDGE_UNAVAILABLE'} : {})}, ORIGIN);
  const timeoutCode = attempt => attempt.bearerSeen ? 'BRIDGE_TIMEOUT'
    : (attempt.apiRequestSeen || attempt.providerReady) ? 'BRIDGE_AUTH_NOT_EXPOSED' : 'BRIDGE_NO_API_REQUEST';
  const stages = ['PROVIDER_READY', 'HEADER_WAITING', 'API_REQUEST_SEEN', 'CREDENTIAL_OBSERVED', 'VALIDATING'];
  const progress = (attempt, stage, apiRequestSeen = attempt.apiRequestSeen, providerReady = attempt.providerReady) => {
    const rank = stages.indexOf(stage);
    if (pending !== attempt || rank < 0) return;
    attempt.apiRequestSeen = attempt.apiRequestSeen || apiRequestSeen === true || stage === 'API_REQUEST_SEEN';
    attempt.providerReady = attempt.providerReady || providerReady === true || stage === 'PROVIDER_READY' || stage === 'HEADER_WAITING';
    attempt.bearerSeen = attempt.bearerSeen || stage === 'CREDENTIAL_OBSERVED' || stage === 'VALIDATING';
    if (attempt.reportedStages.has(stage)) return;
    attempt.reportedStages.add(stage);
    window.postMessage({type: 'AUTO1_MANHEIM_BRIDGE_STATUS', state: 'PROGRESS', requestId: attempt.requestId,
      stage: stages[rank], apiRequestSeen: attempt.apiRequestSeen, bearerSeen: attempt.bearerSeen, providerReady: attempt.providerReady}, ORIGIN);
  };
  const discard = (attempt) => {
    if (pending !== attempt) return;
    clearTimeout(attempt.timer);
    clearInterval(attempt.heartbeat);
    attempt.abort.abort();
    pending = null;
  };
  const stop = (attempt, code) => {
    discard(attempt);
    void chrome.runtime.sendMessage({type: 'AUTO1_BRIDGE_CANCEL', ticket: attempt.ticket}).catch(() => {});
    if (code) status('ERROR', attempt.requestId, code);
  };
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== ORIGIN || !event.data || typeof event.data !== 'object') return;
    const message = event.data;
    if (message.type === 'AUTO1_MANHEIM_BRIDGE_PING') {
      try {
        const info = await chrome.runtime.sendMessage({type: 'AUTO1_BRIDGE_INFO'});
        if (typeof info?.version === 'string' && /^\d+(\.\d+){1,3}$/.test(info.version))
          window.postMessage({type: 'AUTO1_MANHEIM_BRIDGE_STATUS', state: 'READY', version: info.version}, ORIGIN);
      } catch {}
      return;
    }
    if (message.type === 'AUTO1_MANHEIM_RECONNECT_CANCEL') {
      if (pending?.requestId === message.requestId) stop(pending);
      return;
    }
    if (message.type !== 'AUTO1_MANHEIM_RECONNECT') return;
    const expires = Date.parse(message.expiresAt);
    if (!/^[a-f0-9-]{36}$/i.test(message.requestId ?? '') || !/^[A-Za-z0-9_-]{32,128}$/.test(message.ticket ?? '') || !Number.isFinite(expires) || expires <= Date.now() || expires > Date.now() + 122000) return;
    if (pending) { status('ERROR', message.requestId, 'BROWSER_RECONNECT_BUSY'); return; }
    const attempt = {ticket: message.ticket, requestId: message.requestId, expires, consumed: false, abort: new AbortController(), timer: null,
      heartbeat: null, heartbeatPending: false, reportedStages: new Set(), apiRequestSeen: false, bearerSeen: false, providerReady: false};
    pending = attempt;
    attempt.timer = setTimeout(() => stop(attempt, timeoutCode(attempt)), Math.min(120000, expires - Date.now()));
    // Keep MV3's idle worker alive only during this bounded, owner-started operation.
    attempt.heartbeat = setInterval(async () => {
      if (pending !== attempt || attempt.heartbeatPending) return;
      if (Date.now() >= attempt.expires) { stop(attempt, timeoutCode(attempt)); return; }
      attempt.heartbeatPending = true;
      try {
        const result = await chrome.runtime.sendMessage({type: 'AUTO1_BRIDGE_HEARTBEAT', ticket: attempt.ticket});
        if (pending === attempt && result?.ok !== true) stop(attempt, result?.code ?? 'BRIDGE_UNAVAILABLE');
      } catch { if (pending === attempt) stop(attempt, 'BRIDGE_UNAVAILABLE'); }
      finally { attempt.heartbeatPending = false; }
    }, 20000);
    status('WAITING', attempt.requestId);
    try {
      const result = await chrome.runtime.sendMessage({type: 'AUTO1_BRIDGE_START', ticket: attempt.ticket, expiresAt: message.expiresAt});
      if (pending === attempt && result?.state === 'ERROR') stop(attempt, result.code);
    } catch { if (pending === attempt) stop(attempt, 'BRIDGE_UNAVAILABLE'); }
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !pending || message?.ticket !== pending.ticket) return false;
    const attempt = pending;
    if (message.type === 'AUTO1_BRIDGE_PROGRESS') {
      // Copy only a known stage, deriving booleans locally. Never spread arbitrary metadata.
      if ((message.stage === 'PROVIDER_READY' || message.stage === 'HEADER_WAITING') && message.providerReady === true
          && typeof message.apiRequestSeen === 'boolean' && message.bearerSeen === false)
        progress(attempt, message.stage, message.apiRequestSeen, true);
      else if (message.stage === 'API_REQUEST_SEEN' && message.apiRequestSeen === true && message.bearerSeen === false)
        progress(attempt, 'API_REQUEST_SEEN', true, message.providerReady === true);
      else if (message.stage === 'CREDENTIAL_OBSERVED' && typeof message.apiRequestSeen === 'boolean' && message.bearerSeen === true)
        progress(attempt, 'CREDENTIAL_OBSERVED', message.apiRequestSeen, message.providerReady === true);
      return false;
    }
    if (message.type === 'AUTO1_BRIDGE_RESULT' && message.state === 'ERROR') { stop(attempt, message.code); return false; }
    if (message.type !== 'AUTO1_BRIDGE_CREDENTIAL' || attempt.consumed) return false;
    attempt.consumed = true;
    void (async () => {
      try {
        if (Date.now() >= attempt.expires || typeof message.token !== 'string' || message.token.length < 16 || message.token.length > 16000
          || /[\r\n\0]/.test(message.token)) throw new Error();
        progress(attempt, 'CREDENTIAL_OBSERVED', message.apiRequestSeen === true, message.providerReady === true);
        const options = {credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: attempt.abort.signal};
        const csrfResponse = await fetch('/api/v1/auth/csrf', options);
        if (csrfResponse.status === 401) { if (pending === attempt) status('ERROR', attempt.requestId, 'SESSION_EXPIRED'); return; }
        if (!csrfResponse.ok) throw new Error();
        const csrf = await csrfResponse.json();
        if (csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string' || csrf.token.length > 2048) throw new Error();
        progress(attempt, 'VALIDATING');
        const response = await fetch('/api/v1/admin/sources/manheim/browser-reconnect/complete', {...options, method: 'POST',
          headers: {'Content-Type': 'application/json', [csrf.headerName]: csrf.token},
          body: JSON.stringify({ticket: attempt.ticket, token: message.token})});
        const result = await response.json().catch(() => ({}));
        if (pending !== attempt) return;
        if (response.status === 401) status('ERROR', attempt.requestId, 'SESSION_EXPIRED');
        else if (!response.ok || result.connected !== true || result.demoMode !== false) {
          status('ERROR', attempt.requestId, allowedErrors.has(result.code) ? result.code : 'BRIDGE_UNAVAILABLE');
        } else status('CONNECTED', attempt.requestId);
      } catch { if (pending === attempt) status('ERROR', attempt.requestId, 'BRIDGE_UNAVAILABLE'); }
      finally { discard(attempt); reply({ok: true}); }
    })();
    return true;
  });
  window.addEventListener('pagehide', () => { if (pending) stop(pending); });
})();
