import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createBridge, adminSender, bearer, readDeclaredCredential, ADMIN_ORIGIN} from '../bridge.js';

const ticket = 't'.repeat(43);
const requestId = '58c8acf9-28d4-4fa4-982c-118903d8eb44';
const sender = {id: 'extension-test', frameId: 0, tab: {id: 7}, documentId: 'document-7', url: `${ADMIN_ORIGIN}/sources`};
const token = 'synthetic-test-only-bearer-1234567890';
function harness() {
  let now = 100000;
  const sent = [], created = [], updates = [], timers = new Map();
  let nextTimer = 0;
  const chrome = {runtime: {id: sender.id}, tabs: {
    create: async options => { created.push(options); return {id: 11}; },
    update: async (id, options) => { updates.push({id, ...options}); },
    sendMessage: async (id, message, options) => {sent.push({id, message, options}); return {ok: true};}
  }};
  const bridge = createBridge(chrome, {now: () => now,
    setTimer: callback => {timers.set(++nextTimer, callback); return nextTimer;}, clearTimer: id => timers.delete(id)});
  return {bridge, sent, created, updates, chrome,
    attempt: () => ({ticket, expiresAt: new Date(now + 120000).toISOString()}),
    advance: millis => {now += millis;},
    expire: () => {now += 120001; [...timers.values()].forEach(callback => callback());}};
}
const headers = (overrides = {}) => ({url: 'https://api.manheim.com/searches/execute/id/example', tabId: 11,
  initiator: 'https://search.manheim.com', requestHeaders: [{name: 'Authorization', value: `Bearer ${token}`}], ...overrides});
const providerSender = {...sender, tab: {id: 11}, documentId: 'provider-document', documentLifecycle: 'active', url: 'https://search.manheim.com/results'};

test('sender must be the exact live admin top document', () => {
  assert.equal(adminSender(sender, sender.id), true);
  for (const change of [{url: 'http://127.0.0.1:5173/'}, {url: 'https://evil.example/'}, {frameId: 1}, {id: 'other'}, {documentId: ''}]) {
    assert.equal(adminSender({...sender, ...change}, sender.id), false);
  }
});
test('capture requires the created tab, exact API origin, allowed initiator and one bounded Bearer', () => {
  assert.equal(bearer(headers(), 11), token);
  for (const change of [{tabId: 99}, {url: 'https://api.manheim.com.evil.test/'}, {url: 'http://api.manheim.com/'},
    {url: 'https://api.manheim.com:444/'}, {initiator: 'https://evil.test'}, {requestHeaders: []},
    {requestHeaders: [{name: 'Authorization', value: 'Basic whatever'}]},
    {requestHeaders: [{name: 'Authorization', value: `Bearer ${'x'.repeat(16001)}`}]}]) assert.equal(bearer(headers(change), 11), null);
});
test('no owner action means no capture; duplicate requests transfer only once to bound document', async () => {
  const h = harness();
  await h.bridge.headers(headers()); assert.equal(h.sent.length, 0);
  assert.deepEqual(await h.bridge.start(h.attempt(), sender), {state: 'WAITING'});
  assert.deepEqual(h.created, [{url: 'about:blank', active: true}]);
  assert.equal(h.updates[0].url, 'https://search.manheim.com/results');
  await Promise.all([h.bridge.headers(headers()), h.bridge.headers(headers())]);
  assert.equal(h.sent.length, 3);
  assert.equal(h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_CREDENTIAL').length, 1);
  assert.equal(h.sent[2].message.token, token);
  assert.equal(h.sent[0].id, sender.tab.id);
  assert.deepEqual(h.sent[0].options, {documentId: sender.documentId});
});
test('overlapping attempt refused, and cancel is bound to owner document', async () => {
  const h = harness();
  await h.bridge.start(h.attempt(), sender);
  assert.equal((await h.bridge.start(h.attempt(), sender)).code, 'BROWSER_RECONNECT_BUSY');
  h.bridge.cancel({ticket}, {...sender, documentId: 'replacement'});
  assert.equal((await h.bridge.start(h.attempt(), sender)).code, 'BROWSER_RECONNECT_BUSY');
  h.bridge.cancel({ticket}, sender);
  assert.equal((await h.bridge.start(h.attempt(), sender)).state, 'WAITING');
});
test('missing Authorization honestly times out; late headers do not capture', async () => {
  const h = harness();
  await h.bridge.start(h.attempt(), sender);
  await h.bridge.headers(headers({requestHeaders: [{name: 'Accept', value: 'application/json'}]}));
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].message.stage, 'API_REQUEST_SEEN');
  h.expire();
  await h.bridge.headers(headers());
  assert.equal(h.sent.length, 2);
  assert.equal(h.sent[1].message.code, 'BRIDGE_AUTH_NOT_EXPOSED');
  assert.equal('token' in h.sent[0].message, false);
});
test('closing or navigating admin cancels; off-provider navigation cancels', async () => {
  for (const cancel of [b => b.removed(11), b => b.updated(7, {status: 'loading'}), b => b.updated(11, {url: 'https://evil.example/'})]) {
    const h = harness(); await h.bridge.start(h.attempt(), sender); cancel(h.bridge); await h.bridge.headers(headers());
    assert.equal(h.sent.length, 1); assert.equal(h.sent[0].message.code, 'BRIDGE_CANCELLED');
  }
});
test('expired or malformed attempts never open browser tabs', async () => {
  const h = harness();
  for (const value of [{ticket: 'bad', expiresAt: h.attempt().expiresAt}, {ticket, expiresAt: new Date(0).toISOString()},
    {ticket, expiresAt: new Date(999999999).toISOString()}]) assert.equal((await h.bridge.start(value, sender)).code, 'BROWSER_RECONNECT_INVALID');
  assert.equal(h.created.length, 0);
});
test('heartbeat is bound to owner document and ticket, and never recreates an attempt', async () => {
  const h = harness();
  assert.equal(h.bridge.heartbeat({ticket}, sender).ok, false);
  await h.bridge.start(h.attempt(), sender);
  for (const changed of [{...sender, documentId: 'other'}, {...sender, tab: {id: 8}}, {...sender, frameId: 1}, {...sender, url: 'http://127.0.0.1:5173/'}])
    assert.equal(h.bridge.heartbeat({ticket}, changed).ok, false);
  assert.equal(h.bridge.heartbeat({ticket: 'wrong'}, sender).ok, false);
  assert.equal(h.bridge.heartbeat({ticket}, sender).ok, true);
  h.bridge.cancel({ticket}, sender);
  assert.equal(h.bridge.heartbeat({ticket}, sender).ok, false);
  await h.bridge.headers(headers()); assert.equal(h.sent.length, 0);
});
test('heartbeats cannot extend original expiry even if timeout callback was delayed', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender);
  for (let i = 0; i < 5; i++) {h.advance(20000); assert.equal(h.bridge.heartbeat({ticket}, sender).ok, true);}
  h.advance(20000);
  assert.equal(h.bridge.heartbeat({ticket}, sender).code, 'BRIDGE_NO_API_REQUEST');
  await h.bridge.headers(headers()); assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].message.code, 'BRIDGE_NO_API_REQUEST');
});

const contentSource = await readFile(new URL('../content.js', import.meta.url), 'utf8');
function contentHarness({origin = ADMIN_ORIGIN, result = {connected: true, demoMode: false}, ok = true, status = 200,
  heartbeatResult = {ok: true}, heartbeatThrows = false, startResult = {state: 'WAITING'}, infoVersion = '0.3.0'} = {}) {
  const events = {}, publicMessages = [], internal = [], requests = [], runtimeListeners = [], timers = new Map(), intervals = new Map();
  let nextTimer = 0;
  const window = {addEventListener: (name, callback) => {events[name] = callback;}, postMessage: (message, target) => publicMessages.push({message, target})};
  window.top = window;
  const chrome = {runtime: {id: sender.id, sendMessage: async message => {
    internal.push(message);
    if (message.type === 'AUTO1_BRIDGE_INFO') return {version: infoVersion};
    if (message.type === 'AUTO1_BRIDGE_HEARTBEAT') { if (heartbeatThrows) throw new Error('Synthetic worker unavailable'); return heartbeatResult; }
    return startResult;
  },
    onMessage: {addListener: callback => runtimeListeners.push(callback)}}};
  vm.runInNewContext(contentSource, {window, location: {origin}, chrome, Date, Set, AbortController, clearTimeout: id => timers.delete(id),
    setTimeout: callback => {timers.set(++nextTimer, callback); return nextTimer;}, fetch: async (url, options) => {
      requests.push({url, options});
      return url.endsWith('/csrf') ? {ok: true, json: async () => ({headerName: 'X-CSRF-TOKEN', token: 'synthetic-csrf'})}
        : {ok, status, json: async () => result};
    }, setInterval: (callback, delay) => {intervals.set(++nextTimer, {callback, delay}); return nextTimer;}, clearInterval: id => intervals.delete(id)});
  const pageMessage = (data, override = {}) => events.message?.({data, source: window, origin, ...override});
  const begin = () => pageMessage({type: 'AUTO1_MANHEIM_RECONNECT', requestId, ticket, expiresAt: new Date(Date.now() + 110000).toISOString()});
  const credential = () => new Promise(resolve => {
    const asyncReply = runtimeListeners[0]({type: 'AUTO1_BRIDGE_CREDENTIAL', ticket, token}, {id: sender.id}, resolve);
    if (!asyncReply) resolve();
  });
  const runtimeMessage = (message, override = {}) => runtimeListeners[0](message, {id: sender.id, ...override}, () => {});
  return {events, publicMessages, internal, requests, begin, credential, pageMessage, timers, intervals, runtimeMessage,
    beat: () => Promise.all([...intervals.values()].map(item => item.callback()))};
}
test('content never activates on fixture port or other origin', () => {
  assert.deepEqual(Object.keys(contentHarness({origin: 'http://127.0.0.1:5173'}).events), []);
});
test('credential goes only to sameorigin CSRF-protected completion, public statuses contain no secrets', async () => {
  const h = contentHarness(); await h.begin(); await h.credential();
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].url, '/api/v1/admin/sources/manheim/browser-reconnect/complete');
  assert.equal(h.requests[1].options.headers['X-CSRF-TOKEN'], 'synthetic-csrf');
  assert.equal(h.requests[1].options.redirect, 'error');
  assert.deepEqual(JSON.parse(h.requests[1].options.body), {ticket, token});
  const states = h.publicMessages.map(x => x.message.state);
  assert.deepEqual(states, ['WAITING', 'PROGRESS', 'PROGRESS', 'CONNECTED']);
  assert.equal(h.publicMessages[1].message.stage, 'CREDENTIAL_OBSERVED');
  assert.equal(h.publicMessages[2].message.stage, 'VALIDATING');
  assert.equal(h.publicMessages[1].message.requestId, requestId);
  assert.equal(JSON.stringify(h.publicMessages).includes(token), false);
  assert.equal(JSON.stringify(h.publicMessages).includes(ticket), false);
  await h.credential(); assert.equal(h.requests.length, 2);
  assert.equal(h.intervals.size, 0); assert.equal(h.timers.size, 0);
});
test('backend failure or demo reply cannot show CONNECTED and cannot echo server secrets', async () => {
  for (const config of [{result: {connected: true, demoMode: true}}, {ok: false, result: {code: token}}]) {
    const h = contentHarness(config); await h.begin(); await h.credential();
    assert.equal(h.publicMessages.at(-1).message.state, 'ERROR');
    assert.equal(JSON.stringify(h.publicMessages).includes(token), false);
    assert.equal(h.intervals.size, 0);
  }
});
test('public cancel correlates by requestId and prevents late transfer', async () => {
  const h = contentHarness(); await h.begin();
  await h.pageMessage({type: 'AUTO1_MANHEIM_RECONNECT_CANCEL', requestId});
  await h.credential(); assert.equal(h.requests.length, 0);
  assert.equal(h.internal.at(-1).type, 'AUTO1_BRIDGE_CANCEL');
  assert.equal(h.intervals.size, 0);
});
test('expired admin session is distinguished from upstream authorization failure', async () => {
  const expired = contentHarness({ok: false, status: 401, result: {code: 'AUTH_REQUIRED'}});
  await expired.begin(); await expired.credential();
  assert.equal(expired.publicMessages.at(-1).message.code, 'SESSION_EXPIRED');
  const upstream = contentHarness({ok: false, status: 503, result: {code: 'AUTH_REQUIRED'}});
  await upstream.begin(); await upstream.credential();
  assert.equal(upstream.publicMessages.at(-1).message.code, 'AUTH_REQUIRED');
});
test('content sends heartbeat every20seconds only while pending and stops on pagehide', async () => {
  const h = contentHarness(); assert.equal(h.intervals.size, 0);
  await h.begin(); assert.equal(h.intervals.size, 1);
  assert.equal([...h.intervals.values()][0].delay, 20000);
  await h.beat();
  assert.deepEqual(JSON.parse(JSON.stringify(h.internal.at(-1))), {type: 'AUTO1_BRIDGE_HEARTBEAT', ticket});
  assert.equal(h.intervals.size, 1);
  h.events.pagehide();
  assert.equal(h.intervals.size, 0); assert.equal(h.timers.size, 0);
  const count = h.internal.length; await h.beat(); assert.equal(h.internal.length, count);
});
test('worker lost state or heartbeat failure cleans up interval and prevents credential transfer', async () => {
  for (const config of [{heartbeatResult: {ok: false, code: 'BRIDGE_CANCELLED'}}, {heartbeatThrows: true}, {heartbeatResult: undefined, startResult: {state: 'ERROR', code: 'BROWSER_RECONNECT_BUSY'}}]) {
    const h = contentHarness(config); await h.begin(); await h.beat();
    assert.equal(h.intervals.size, 0); assert.equal(h.timers.size, 0);
    assert.equal(h.publicMessages.at(-1).message.state, 'ERROR');
    await h.credential(); assert.equal(h.requests.length, 0);
  }
});
test('timeout clears heartbeat and prevents a late response from reviving the attempt', async () => {
  const h = contentHarness(); await h.begin();
  [...h.timers.values()].forEach(callback => callback());
  assert.equal(h.intervals.size, 0); assert.equal(h.timers.size, 0);
  assert.equal(h.publicMessages.at(-1).message.code, 'BRIDGE_NO_API_REQUEST');
  await h.credential(); assert.equal(h.requests.length, 0);
});
test('only the allowed API on the created tab can change timeout diagnosis', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender);
  await h.bridge.headers(headers({tabId: 999}));
  await h.bridge.headers(headers({url: 'https://other.example/?private=do-not-report'}));
  assert.equal(h.sent.length, 0);
  h.expire();
  assert.equal(h.sent[0].message.code, 'BRIDGE_NO_API_REQUEST');
});
test('repeated API traffic produces one sanitized progress update, never request metadata', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender);
  const details = headers({url: 'https://api.manheim.com/path-private?secret=never-forward', requestHeaders: []});
  for (let i = 0; i < 50; i++) await h.bridge.headers(details);
  assert.equal(h.sent.length, 1);
  assert.deepEqual(h.sent[0].message, {type: 'AUTO1_BRIDGE_PROGRESS', ticket,
    stage: 'API_REQUEST_SEEN', apiRequestSeen: true, bearerSeen: false, providerReady: false});
  assert.equal(JSON.stringify(h.sent).includes('private'), false);
  h.expire(); assert.equal(h.sent.at(-1).message.code, 'BRIDGE_AUTH_NOT_EXPOSED');
});
test('captured credential with pending validation retains generic processing timeout', async () => {
  const h = harness();
  const originalSend = h.chrome.tabs.sendMessage;
  let finish;
  h.chrome.tabs.sendMessage = async (...args) => {
    await originalSend(...args);
    if (args[1].type === 'AUTO1_BRIDGE_CREDENTIAL') return new Promise(resolve => {finish = resolve;});
    return {ok: true};
  };
  await h.bridge.start(h.attempt(), sender);
  const capture = h.bridge.headers(headers());
  await Promise.resolve(); await Promise.resolve();
  h.expire();
  assert.equal(h.sent.at(-1).message.code, 'BRIDGE_TIMEOUT');
  finish({ok: true}); await capture;
});
test('progress is bounded, correlated and sanitized; stale or wrong extension messages are ignored', async () => {
  const h = contentHarness(); await h.begin();
  const message = {type: 'AUTO1_BRIDGE_PROGRESS', ticket, stage: 'API_REQUEST_SEEN', apiRequestSeen: true, bearerSeen: false,
    token, url: 'https://api.manheim.com/private?secret=private'};
  h.runtimeMessage({...message, ticket: 'different-attempt'});
  h.runtimeMessage(message, {id: 'other-extension'});
  h.runtimeMessage({...message, stage: token});
  assert.equal(h.publicMessages.length, 1);
  for (let i = 0; i < 50; i++) h.runtimeMessage(message);
  assert.equal(h.publicMessages.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(h.publicMessages.at(-1).message)), {
    type: 'AUTO1_MANHEIM_BRIDGE_STATUS', state: 'PROGRESS', requestId,
    stage: 'API_REQUEST_SEEN', apiRequestSeen: true, bearerSeen: false, providerReady: false});
  const publicJson = JSON.stringify(h.publicMessages);
  for (const secret of [token, ticket, 'private']) assert.equal(publicJson.includes(secret), false);
  [...h.timers.values()].forEach(callback => callback());
  assert.equal(h.publicMessages.at(-1).message.code, 'BRIDGE_AUTH_NOT_EXPOSED');
  const count = h.publicMessages.length; h.runtimeMessage(message); assert.equal(h.publicMessages.length, count);
  assert.equal(h.intervals.size, 0);
});
test('content processing timeout and monotonic stages do not regress to missing-auth error', async () => {
  const h = contentHarness(); await h.begin();
  h.runtimeMessage({type: 'AUTO1_BRIDGE_PROGRESS', ticket, stage: 'CREDENTIAL_OBSERVED', apiRequestSeen: true, bearerSeen: true});
  h.runtimeMessage({type: 'AUTO1_BRIDGE_PROGRESS', ticket, stage: 'API_REQUEST_SEEN', apiRequestSeen: true, bearerSeen: false});
  assert.equal(h.publicMessages.length, 3);
  assert.equal(h.publicMessages.at(-1).message.bearerSeen, true);
  [...h.timers.values()].forEach(callback => callback());
  assert.equal(h.publicMessages.at(-1).message.code, 'BRIDGE_TIMEOUT');
});
test('provider arm rejects wrong tab, frame, origin, document state and absent owner attempt', async () => {
  const h = harness(); assert.equal(h.bridge.providerReady(providerSender).armed, false);
  await h.bridge.start(h.attempt(), sender);
  for (const value of [{tab: {id: 99}}, {frameId: 1}, {id: 'other-extension'}, {url: 'https://search.manheim.com.evil.test/'},
    {url: 'http://search.manheim.com/'}, {url: 'https://api.manheim.com/'}, {documentId: ''}, {documentLifecycle: 'prerender'}])
    assert.equal(h.bridge.providerReady({...providerSender, ...value}).armed, false);
  const arm = h.bridge.providerReady(providerSender);
  assert.equal(arm.armed, true); assert.equal(arm.ticket, ticket);
  assert.equal(h.bridge.providerReady({...providerSender, documentId: 'other-document', documentLifecycle: 'cached'}).armed, false);
});
test('provider credential requires armed document, ticket and unexpired attempt', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender);
  assert.equal((await h.bridge.providerCredential({ticket, token}, providerSender)).accepted, false);
  h.bridge.providerReady(providerSender);
  for (const value of [{ticket: 'wrong', token}, {ticket, token: 'bad\nsecret'}, {ticket, token: 'x'.repeat(16001)}])
    assert.equal((await h.bridge.providerCredential(value, providerSender)).accepted, false);
  assert.equal((await h.bridge.providerCredential({ticket, token}, {...providerSender, documentId: 'replaced'})).accepted, false);
  h.advance(120000);
  assert.equal(h.bridge.providerCheck({ticket}, providerSender).armed, false);
  assert.equal((await h.bridge.providerCredential({ticket, token}, providerSender)).accepted, false);
  assert.equal(h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_CREDENTIAL').length, 0);
});
test('concurrent DOM and header credentials deliver once and stop provider document', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  await Promise.all([h.bridge.providerCredential({ticket, token}, providerSender), h.bridge.headers(headers())]);
  const credentials = h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_CREDENTIAL');
  assert.equal(credentials.length, 1); assert.equal(credentials[0].message.apiRequestSeen, false);
  assert.equal(h.sent.filter(item => item.message.type === 'AUTO1_PROVIDER_STOP').length, 1);
  assert.equal(h.bridge.providerCheck({ticket}, providerSender).armed, false);
});
test('late loading preserves current binding; active replacement retires previous document', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  h.bridge.updated(11, {status: 'loading'});
  assert.equal(h.bridge.providerCheck({ticket}, providerSender).armed, true);
  assert.equal(h.bridge.providerReady({...providerSender, documentId: 'new-document', url: 'https://home.manheim.com/'}).armed, true);
  assert.equal((await h.bridge.providerCredential({ticket, token}, providerSender)).accepted, false);
  assert.equal(h.bridge.providerReady(providerSender).armed, false);
  assert.equal(h.bridge.providerCheck({ticket}, {...providerSender, documentId: 'new-document', url: 'https://home.manheim.com/'}).armed, true);
});
test('DOM credential progress does not claim an API request was seen', async () => {
  const h = contentHarness(); await h.begin();
  h.runtimeMessage({type: 'AUTO1_BRIDGE_PROGRESS', ticket, stage: 'CREDENTIAL_OBSERVED', apiRequestSeen: false, bearerSeen: true});
  assert.equal(h.publicMessages.at(-1).message.apiRequestSeen, false);
  [...h.timers.values()].forEach(callback => callback());
  assert.equal(h.publicMessages.at(-1).message.code, 'BRIDGE_TIMEOUT');
});

const providerSource = await readFile(new URL('../provider.js', import.meta.url), 'utf8');
async function settle() {for (let i = 0; i < 12; i++) await Promise.resolve();}
function providerHarness({armed = true, active = true, attribute = token, property, origin = 'https://search.manheim.com', rearmTicket = ticket} = {}) {
  let clock = Date.now();
  const messages = [], reads = [], timers = new Map(), events = {}, listeners = [];
  let timerId = 0;
  let readyCount = 0;
  const initialExpiry = clock + 10000;
  class FakeDate extends Date {static now() {return clock;}}
  const window = {addEventListener: (name, callback) => {events[name] = callback;},
    postMessage: () => {throw new Error('Provider must never publish credentials to page');}};
  window.top = window;
  const chrome = {runtime: {id: sender.id, onMessage: {addListener: callback => listeners.push(callback)}, sendMessage: async message => {
    messages.push(message);
    if (message.type === 'AUTO1_PROVIDER_READY') return {armed, ticket: ++readyCount > 1 ? rearmTicket : ticket, expiresAt: new Date(initialExpiry).toISOString()};
    if (message.type === 'AUTO1_PROVIDER_CHECK') return {armed: typeof active === 'function' ? active() : active};
    return {accepted: true};
  }}};
  vm.runInNewContext(providerSource, {window, location: {origin}, chrome, Date: FakeDate,
    document: {querySelector: selector => {reads.push(selector); assert.equal(selector, 'mcom-header'); return {
      getAttribute: name => {reads.push(name); assert.equal(name, 'token'); return attribute;},
      get token() {reads.push('token-property'); return property;}};}},
    setTimeout: (callback, delay) => {assert.equal(delay, 500); timers.set(++timerId, callback); return timerId;}, clearTimeout: id => timers.delete(id)});
  return {messages, reads, timers, events, listeners, advance: millis => {clock += millis;},
    tick: async () => {const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); await settle();}};
}
test('provider never reads page before private arm; retries readiness for at most five seconds', async () => {
  const h = providerHarness({armed: false}); await settle();
  assert.equal(h.reads.length, 0); assert.equal(h.timers.size, 1);
  h.advance(5000); await h.tick();
  assert.equal(h.reads.length, 0); assert.equal(h.timers.size, 0);
  assert.equal(h.messages.every(item => item.type === 'AUTO1_PROVIDER_READY'), true);
});
test('provider rechecks authorization before exact attribute read and privately sends one credential', async () => {
  const h = providerHarness(); await settle();
  assert.deepEqual(h.reads, ['mcom-header', 'token']);
  assert.deepEqual(h.messages.map(item => item.type), ['AUTO1_PROVIDER_READY', 'AUTO1_PROVIDER_CHECK', 'AUTO1_PROVIDER_CREDENTIAL']);
  assert.equal(h.messages[2].token, token); assert.equal(h.timers.size, 0);
  await h.tick(); assert.equal(h.reads.length, 2);
});
test('cancelled/restarted worker rejects provider before DOM read', async () => {
  const h = providerHarness({active: false}); await settle();
  await h.tick();
  assert.equal(h.reads.length, 0); assert.equal(h.timers.size, 0);
});
test('provider poll stops on deadline, pagehide and matching private STOP', async () => {
  for (const end of ['expiry', 'pagehide', 'stop']) {
    const h = providerHarness({attribute: null}); await settle(); assert.equal(h.timers.size, 1);
    if (end === 'expiry') {h.advance(10000); await h.tick();}
    else if (end === 'pagehide') h.events.pagehide();
    else h.listeners[0]({type: 'AUTO1_PROVIDER_STOP', ticket}, {id: sender.id});
    assert.equal(h.timers.size, 0); assert.equal(h.reads.length, 2);
  }
});
test('provider script ignores unrelated origins', async () => {
  const h = providerHarness({origin: 'https://other.example'}); await settle();
  assert.equal(h.messages.length, 0); assert.equal(h.reads.length, 0);
});
test('isolated provider requests private MAIN probe only when the attribute is absent or empty', async () => {
  for (const attribute of [null, '']) {
    const h = providerHarness({attribute, property: token}); await settle();
    assert.deepEqual(h.reads, ['mcom-header', 'token']);
    assert.equal(h.messages.at(-1).type, 'AUTO1_PROVIDER_PROPERTY');
    assert.equal('token' in h.messages.at(-1), false);
  }
  const existing = providerHarness({attribute: 'nonempty-but-invalid', property: token}); await settle();
  // The nonempty string is a syntactically valid opaque token, so choose an invalid character explicitly below.
  assert.equal(existing.reads.includes('token-property'), false);
  const invalid = providerHarness({attribute: 'not a bearer', property: token}); await settle();
  assert.equal(invalid.reads.includes('token-property'), false);
  assert.equal(invalid.messages.some(item => item.type === 'AUTO1_PROVIDER_CREDENTIAL'), false);
  assert.equal(invalid.messages.at(-1).type, 'AUTO1_PROVIDER_WAITING');
});
test('MAIN reader only reads the declared component field and returns bounded primitive', () => {
  for (const attribute of [null, '', token, 'not a bearer']) {
    const reads = [];
    const window = {postMessage: () => {throw new Error('No page messages');}}; window.top = window;
    const result = vm.runInNewContext(`(${readDeclaredCredential.toString()})()`, {window, location: {origin: 'https://search.manheim.com'},
      document: {querySelector: selector => {reads.push(selector); assert.equal(selector, 'mcom-header'); return {
        getAttribute: name => {reads.push(name); assert.equal(name, 'token'); return attribute;},
        get token() {reads.push('token-property'); return token;}};}}});
    assert.equal(result, attribute === 'not a bearer' ? null : token);
    assert.equal(reads.includes('token-property'), attribute === null || attribute === '');
  }
  const window = {}; window.top = window;
  assert.equal(vm.runInNewContext(`(${readDeclaredCredential.toString()})()`, {window, location: {origin: 'https://other.example'},
    document: {querySelector: () => {throw new Error('Wrong origin must never be read');}}}), null);
});
test('MAIN probe requires scripting capability and a bound active unexpired provider document', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  assert.equal((await h.bridge.providerProperty({ticket}, providerSender)).accepted, false);
  assert.equal(h.sent.some(item => item.message.code === 'BRIDGE_PERMISSION_REQUIRED'), true);
  const guarded = harness(); let calls = 0;
  guarded.chrome.scripting = {executeScript: async () => {calls++; return [];}};
  await guarded.bridge.start(guarded.attempt(), sender); guarded.bridge.providerReady(providerSender);
  for (const change of [{tab: {id: 99}}, {documentId: 'wrong'}, {frameId: 1}, {documentLifecycle: 'cached'}, {url: 'https://other.example'}])
    assert.equal((await guarded.bridge.providerProperty({ticket}, {...providerSender, ...change})).accepted, false);
  assert.equal((await guarded.bridge.providerProperty({ticket: 'wrong'}, providerSender)).accepted, false);
  guarded.advance(120000);
  assert.equal((await guarded.bridge.providerProperty({ticket}, providerSender)).accepted, false);
  assert.equal(calls, 0);
});
test('MAIN probe uses only fixed function on exact document and delivers through common single-use path', async () => {
  const h = harness(); const calls = [];
  h.chrome.scripting = {executeScript: async spec => {calls.push(spec); return [{frameId: 0, documentId: providerSender.documentId, result: token}];}};
  await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  assert.equal((await h.bridge.providerProperty({ticket}, providerSender)).completed, true);
  assert.equal(calls.length, 1); assert.equal(calls[0].world, 'MAIN'); assert.equal(calls[0].func, readDeclaredCredential);
  assert.deepEqual(calls[0].target, {tabId: 11, documentIds: [providerSender.documentId]});
  assert.equal('args' in calls[0], false); assert.equal('files' in calls[0], false);
  await h.bridge.headers(headers());
  assert.equal(h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_CREDENTIAL').length, 1);
});
test('MAIN probe results after cancellation, navigation, expiry or competing header capture are discarded', async () => {
  for (const end of ['cancel', 'navigate', 'expire', 'header']) {
    const h = harness(); let finish;
    h.chrome.scripting = {executeScript: () => new Promise(resolve => {finish = resolve;})};
    await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
    const result = h.bridge.providerProperty({ticket}, providerSender);
    if (end === 'cancel') h.bridge.cancel({ticket}, sender);
    if (end === 'navigate') h.bridge.providerReady({...providerSender, documentId: 'new-document'});
    if (end === 'expire') h.advance(120000);
    if (end === 'header') await h.bridge.headers(headers());
    finish([{frameId: 0, documentId: providerSender.documentId, result: token}]);
    assert.equal((await result).accepted, false);
    assert.equal(h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_CREDENTIAL').length, end === 'header' ? 1 : 0);
  }
});
test('MAIN probe is one in flight, no faster than500ms and at most240 calls in original deadline', async () => {
  const h = harness(); let finish, calls = 0;
  h.chrome.scripting = {executeScript: () => {calls++; return new Promise(resolve => {finish = resolve;});}};
  await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  const first = h.bridge.providerProperty({ticket}, providerSender);
  await h.bridge.providerProperty({ticket}, providerSender); assert.equal(calls, 1);
  finish([{frameId: 0, documentId: providerSender.documentId, result: null}]); await first;
  await h.bridge.providerProperty({ticket}, providerSender); assert.equal(calls, 1);
  h.chrome.scripting.executeScript = async () => {calls++; return [{frameId: 0, documentId: providerSender.documentId, result: null}];};
  for (let i = 1; i < 240; i++) {h.advance(500); await h.bridge.providerProperty({ticket}, providerSender);}
  assert.equal(calls, 240);
  h.advance(500); await h.bridge.providerProperty({ticket}, providerSender); assert.equal(calls, 240);
});
test('MAIN probe errors and malformed or wrong-document returns fail closed without echoing raw values', async () => {
  for (const response of [new Error(token), [{frameId: 1, documentId: providerSender.documentId, result: token}],
    [{frameId: 0, documentId: 'wrong', result: token}], [{frameId: 0, documentId: providerSender.documentId, result: {secret: token}}]]) {
    const h = harness(); h.chrome.scripting = {executeScript: async () => {if (response instanceof Error) throw response; return response;}};
    await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
    assert.equal((await h.bridge.providerProperty({ticket}, providerSender)).accepted, false);
    assert.equal(h.sent.some(item => item.message.code === 'BRIDGE_PROPERTY_UNAVAILABLE'), true);
    assert.equal(JSON.stringify(h.sent).includes(token), false);
  }
});
test('one same-ticket rearm can recover transition race without reading until rechecked', async () => {
  let checks = 0;
  const h = providerHarness({active: () => ++checks > 1}); await settle();
  assert.equal(h.reads.length, 0);
  assert.equal(h.messages.filter(item => item.type === 'AUTO1_PROVIDER_READY').length, 2);
  await h.tick();
  assert.equal(h.messages.at(-1).type, 'AUTO1_PROVIDER_CREDENTIAL');
  assert.equal(checks, 2);
});
test('rearm cannot switch to another ticket and cannot loop on repeated rejection', async () => {
  const wrong = providerHarness({active: false, rearmTicket: 'x'.repeat(43)}); await settle();
  assert.equal(wrong.reads.length, 0); assert.equal(wrong.timers.size, 0);
  const denied = providerHarness({active: false}); await settle(); await denied.tick();
  assert.equal(denied.messages.filter(item => item.type === 'AUTO1_PROVIDER_READY').length, 2);
  assert.equal(denied.reads.length, 0); assert.equal(denied.timers.size, 0);
});
test('retired documents cannot reclaim binding and navigation bookkeeping stays bounded', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender);
  h.bridge.providerReady(providerSender);
  for (let i = 1; i <= 16; i++) assert.equal(h.bridge.providerReady({...providerSender, documentId: `new-${i}`}).armed, true);
  assert.equal(h.bridge.providerReady(providerSender).armed, false);
  assert.equal(h.bridge.providerReady({...providerSender, documentId: 'new-17'}).armed, false);
  assert.equal(h.bridge.providerCheck({ticket}, {...providerSender, documentId: 'new-16'}).armed, false);
  assert.equal(h.sent.some(item => item.message.code === 'BRIDGE_CANCELLED'), true);
});
test('provider readiness and header waiting are bounded diagnostics and distinguish timeout', async () => {
  const h = harness(); await h.bridge.start(h.attempt(), sender); h.bridge.providerReady(providerSender);
  for (let i = 0; i < 20; i++) h.bridge.providerWaiting({ticket}, providerSender);
  const progress = h.sent.filter(item => item.message.type === 'AUTO1_BRIDGE_PROGRESS');
  assert.deepEqual(progress.map(item => item.message.stage), ['PROVIDER_READY', 'HEADER_WAITING']);
  assert.equal(progress.every(item => item.message.providerReady && !item.message.apiRequestSeen && !item.message.bearerSeen), true);
  h.expire(); assert.equal(h.sent.some(item => item.message.code === 'BRIDGE_AUTH_NOT_EXPOSED'), true);
  const content = contentHarness(); await content.begin();
  for (const stage of ['PROVIDER_READY', 'HEADER_WAITING']) content.runtimeMessage({type: 'AUTO1_BRIDGE_PROGRESS', ticket,
    stage, providerReady: true, apiRequestSeen: false, bearerSeen: false, value: token});
  [...content.timers.values()].forEach(callback => callback());
  assert.equal(content.publicMessages.at(-1).message.code, 'BRIDGE_AUTH_NOT_EXPOSED');
  assert.equal(JSON.stringify(content.publicMessages).includes(token), false);
});
test('READY reports only a valid version returned by the actual worker', async () => {
  const h = contentHarness(); await h.pageMessage({type: 'AUTO1_MANHEIM_BRIDGE_PING'});
  assert.equal(h.internal[0].type, 'AUTO1_BRIDGE_INFO');
  assert.deepEqual(JSON.parse(JSON.stringify(h.publicMessages[0].message)), {type: 'AUTO1_MANHEIM_BRIDGE_STATUS', state: 'READY', version: '0.3.0'});
  const invalid = contentHarness({infoVersion: token}); await invalid.pageMessage({type: 'AUTO1_MANHEIM_BRIDGE_PING'});
  assert.equal(invalid.publicMessages.length, 0);
});
