export const ADMIN_ORIGIN = 'http://127.0.0.1:5174';
export const SEARCH_URL = 'https://search.manheim.com/results';
export const MAX_WAIT_MS = 120_000;
const ticketPattern = /^[A-Za-z0-9_-]{32,128}$/;

// Serialized by Chrome into MAIN. No arguments, extension state or page messaging.
// The host page can interfere with MAIN execution; all returned data is revalidated by the worker.
export function readDeclaredCredential() {
  if (window.top !== window || !['https://search.manheim.com', 'https://home.manheim.com'].includes(location.origin)) return null;
  const header = document.querySelector('mcom-header');
  const attribute = header?.getAttribute('token');
  const value = attribute === null || attribute === undefined || attribute === '' ? header?.token : attribute;
  return typeof value === 'string' && value.length >= 16 && value.length <= 16000 && /^[A-Za-z0-9._~+/-]+=*$/.test(value) ? value : null;
}

export function adminSender(sender, extensionId) {
  try {
    return sender.id === extensionId && sender.frameId === 0 && Number.isInteger(sender.tab?.id)
      && typeof sender.documentId === 'string' && sender.documentId.length > 0
      && new URL(sender.url).origin === ADMIN_ORIGIN;
  } catch { return false; }
}
export function validAttempt(message, now) {
  const expires = Date.parse(message?.expiresAt);
  return ticketPattern.test(message?.ticket ?? '') && Number.isFinite(expires)
    && expires > now && expires <= now + MAX_WAIT_MS + 2000;
}
export function bearer(details, tabId) {
  try {
    const target = new URL(details.url);
    if (details.tabId !== tabId || target.origin !== 'https://api.manheim.com') return null;
    if (!['https://search.manheim.com', 'https://home.manheim.com', 'https://api.manheim.com'].includes(details.initiator)) return null;
    const values = (details.requestHeaders ?? []).filter(h => h.name.toLowerCase() === 'authorization');
    if (values.length !== 1 || typeof values[0].value !== 'string') return null;
    const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i.exec(values[0].value);
    return match && match[1].length >= 16 && match[1].length <= 16000 ? match[1] : null;
  } catch { return null; }
}
function eligibleRequest(details, tabId) {
  try {return details.tabId === tabId && new URL(details.url).origin === 'https://api.manheim.com';}
  catch {return false;}
}
const timeoutCode = attempt => attempt.bearerSeen ? 'BRIDGE_TIMEOUT'
  : (attempt.apiRequestSeen || attempt.providerReadySeen) ? 'BRIDGE_AUTH_NOT_EXPOSED' : 'BRIDGE_NO_API_REQUEST';

// Only in-memory state. A service-worker restart loses the attempt and fails closed.
export function createBridge(chrome, {now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
  let pending = null;
  const report = (attempt, code) => chrome.tabs.sendMessage(attempt.adminTabId,
    {type: 'AUTO1_BRIDGE_RESULT', ticket: attempt.ticket, state: 'ERROR', code},
    {documentId: attempt.documentId}).catch(() => {});
  const progress = (attempt, stage) => chrome.tabs.sendMessage(attempt.adminTabId,
    {type: 'AUTO1_BRIDGE_PROGRESS', ticket: attempt.ticket, stage,
      apiRequestSeen: attempt.apiRequestSeen, bearerSeen: attempt.bearerSeen, providerReady: attempt.providerReadySeen},
    {documentId: attempt.documentId}).catch(() => {});
  const clear = (attempt) => {
    if (pending !== attempt) return;
    clearTimer(attempt.timer);
    pending = null;
    if (attempt.providerDocumentId) void chrome.tabs.sendMessage(attempt.providerTabId,
      {type: 'AUTO1_PROVIDER_STOP', ticket: attempt.ticket}, {documentId: attempt.providerDocumentId}).catch(() => {});
  };
  const fail = (attempt, code) => { clear(attempt); void report(attempt, code); };
  const owns = (attempt, sender) => attempt.adminTabId === sender.tab.id && attempt.documentId === sender.documentId;
  async function start(message, sender) {
    if (!adminSender(sender, chrome.runtime.id) || !validAttempt(message, now())) return {state: 'ERROR', code: 'BROWSER_RECONNECT_INVALID'};
    if (pending) return {state: 'ERROR', code: 'BROWSER_RECONNECT_BUSY'};
    const attempt = {ticket: message.ticket, expires: Math.min(Date.parse(message.expiresAt), now() + MAX_WAIT_MS),
      adminTabId: sender.tab.id, documentId: sender.documentId, providerTabId: null, captured: false,
      providerDocumentId: null, retiredDocumentIds: new Set(), providerReadySeen: false, headerWaitingSeen: false,
      apiRequestSeen: false, bearerSeen: false, mainProbeInFlight: false, mainProbeCount: 0, lastMainProbeAt: -Infinity, timer: null};
    pending = attempt;
    attempt.timer = setTimer(() => fail(attempt, timeoutCode(attempt)), attempt.expires - now());
    try {
      // Assign the tab before navigating, so a fast authenticated request is not missed.
      const tab = await chrome.tabs.create({url: 'about:blank', active: true});
      if (pending !== attempt) return {state: 'ERROR', code: 'BRIDGE_CANCELLED'};
      attempt.providerTabId = tab.id;
      await chrome.tabs.update(tab.id, {url: SEARCH_URL});
      return pending === attempt ? {state: 'WAITING'} : {state: 'ERROR', code: 'BRIDGE_CANCELLED'};
    } catch { fail(attempt, 'BRIDGE_UNAVAILABLE'); return {state: 'ERROR', code: 'BRIDGE_UNAVAILABLE'}; }
  }
  function cancel(message, sender) {
    if (adminSender(sender, chrome.runtime.id) && pending && owns(pending, sender) && pending.ticket === message.ticket) {
      clear(pending);
    }
    return {ok: true};
  }
  function heartbeat(message, sender) {
    const attempt = pending;
    if (!adminSender(sender, chrome.runtime.id) || !attempt || !owns(attempt, sender) || attempt.ticket !== message.ticket)
      return {ok: false, code: 'BRIDGE_CANCELLED'};
    if (now() >= attempt.expires) { const code = timeoutCode(attempt); fail(attempt, code); return {ok: false, code}; }
    // Never extend the deadline or restore a lost/restarted worker's attempt.
    return {ok: true};
  }
  function providerSender(sender, attempt) {
    try {
      return sender.id === chrome.runtime.id && sender.frameId === 0 && sender.tab?.id === attempt.providerTabId
        && typeof sender.documentId === 'string' && sender.documentId.length > 0
        && sender.documentLifecycle === 'active'
        && ['https://search.manheim.com', 'https://home.manheim.com'].includes(new URL(sender.url).origin);
    } catch { return false; }
  }
  function providerReady(sender) {
    const attempt = pending;
    if (!attempt || attempt.captured || now() >= attempt.expires || !providerSender(sender, attempt)
      || attempt.retiredDocumentIds.has(sender.documentId)) return {armed: false};
    if (attempt.providerDocumentId && attempt.providerDocumentId !== sender.documentId) {
      if (attempt.retiredDocumentIds.size >= 16) { fail(attempt, 'BRIDGE_CANCELLED'); return {armed: false}; }
      attempt.retiredDocumentIds.add(attempt.providerDocumentId);
    }
    attempt.providerDocumentId = sender.documentId;
    if (!attempt.providerReadySeen) {attempt.providerReadySeen = true; void progress(attempt, 'PROVIDER_READY');}
    return {armed: true, ticket: attempt.ticket, expiresAt: new Date(attempt.expires).toISOString()};
  }
  function providerCheck(message, sender) {
    const attempt = pending;
    return {armed: Boolean(attempt && !attempt.captured && now() < attempt.expires && providerSender(sender, attempt)
      && attempt.providerDocumentId === sender.documentId && attempt.ticket === message.ticket)};
  }
  function providerWaiting(message, sender) {
    if (!providerCheck(message, sender).armed) return {accepted: false};
    if (!pending.headerWaitingSeen) { pending.headerWaitingSeen = true; void progress(pending, 'HEADER_WAITING'); }
    return {accepted: true};
  }
  async function providerProperty(message, sender) {
    if (!providerCheck(message, sender).armed) return {accepted: false};
    const attempt = pending;
    const documentId = attempt.providerDocumentId;
    if (!chrome.scripting?.executeScript) { fail(attempt, 'BRIDGE_PERMISSION_REQUIRED'); return {accepted: false}; }
    if (attempt.mainProbeInFlight || now() - attempt.lastMainProbeAt < 500) return {accepted: true, completed: false};
    if (attempt.mainProbeCount >= 240) { fail(attempt, 'BRIDGE_PROPERTY_UNAVAILABLE'); return {accepted: false}; }
    attempt.mainProbeInFlight = true;
    attempt.mainProbeCount++;
    attempt.lastMainProbeAt = now();
    try {
      const results = await chrome.scripting.executeScript({target: {tabId: attempt.providerTabId, documentIds: [documentId]},
        world: 'MAIN', injectImmediately: true, func: readDeclaredCredential});
      // An old document's result must never cross a navigation, expiry, cancellation or competing capture.
      if (pending !== attempt || attempt.providerDocumentId !== documentId || !providerCheck(message, sender).armed)
        return {accepted: false};
      if (!Array.isArray(results) || results.length !== 1 || results[0].frameId !== 0 || results[0].documentId !== documentId) {
        fail(attempt, 'BRIDGE_PROPERTY_UNAVAILABLE'); return {accepted: false};
      }
      const token = results[0].result;
      if (token === null || token === undefined) return {accepted: true, completed: false};
      if (typeof token !== 'string' || token.length < 16 || token.length > 16000 || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
        fail(attempt, 'BRIDGE_PROPERTY_UNAVAILABLE'); return {accepted: false};
      }
      return {accepted: true, completed: await deliver(attempt, token)};
    } catch {
      if (pending === attempt && attempt.providerDocumentId === documentId) fail(attempt, 'BRIDGE_PROPERTY_UNAVAILABLE');
      return {accepted: false};
    } finally { attempt.mainProbeInFlight = false; }
  }
  async function deliver(attempt, token) {
    if (pending !== attempt || attempt.captured || now() >= attempt.expires) return false;
    attempt.captured = true;
    attempt.bearerSeen = true;
    void progress(attempt, 'CREDENTIAL_OBSERVED');
    try {
      await chrome.tabs.sendMessage(attempt.adminTabId,
        {type: 'AUTO1_BRIDGE_CREDENTIAL', ticket: attempt.ticket, token,
          apiRequestSeen: attempt.apiRequestSeen, providerReady: attempt.providerReadySeen},
        {documentId: attempt.documentId});
      clear(attempt);
      return true;
    } catch { fail(attempt, 'BRIDGE_UNAVAILABLE'); return false; }
  }
  async function providerCredential(message, sender) {
    if (!providerCheck(message, sender).armed || typeof message.token !== 'string'
      || message.token.length < 16 || message.token.length > 16000 || !/^[A-Za-z0-9._~+/-]+=*$/.test(message.token))
      return {accepted: false};
    return {accepted: await deliver(pending, message.token)};
  }
  async function headers(details) {
    const attempt = pending;
    if (!attempt || attempt.captured) return;
    if (now() >= attempt.expires) { fail(attempt, timeoutCode(attempt)); return; }
    if (!eligibleRequest(details, attempt.providerTabId)) return;
    if (!attempt.apiRequestSeen) {
      attempt.apiRequestSeen = true;
      void progress(attempt, 'API_REQUEST_SEEN');
    }
    const token = bearer(details, attempt.providerTabId);
    if (!token) return;
    await deliver(attempt, token);
  }
  function removed(tabId) {
    if (pending && (tabId === pending.adminTabId || tabId === pending.providerTabId)) fail(pending, 'BRIDGE_CANCELLED');
  }
  function updated(tabId, changes) {
    const attempt = pending;
    if (!attempt) return;
    if (tabId === attempt.adminTabId && (changes.url || changes.status === 'loading')) { fail(attempt, 'BRIDGE_CANCELLED'); return; }
    // Loading events can arrive after the new document's READY. Do not erase its binding.
    // A new active top-frame READY replaces the old document and permanently retires it.
    if (tabId === attempt.providerTabId && changes.url) {
      try {
        const target = new URL(changes.url);
        if (target.protocol === 'https:' && (target.hostname === 'manheim.com' || target.hostname.endsWith('.manheim.com'))) return;
      } catch {}
      fail(attempt, 'BRIDGE_CANCELLED');
    }
  }
  return {start, cancel, heartbeat, headers, removed, updated, providerReady, providerCheck, providerWaiting, providerProperty, providerCredential};
}
