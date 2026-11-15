import {createBridge, adminSender} from './bridge.js';
const bridge = createBridge(chrome);
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === 'AUTO1_BRIDGE_INFO') {
    if (adminSender(sender, chrome.runtime.id)) reply({version: chrome.runtime.getManifest().version});
    return false;
  }
  if (message?.type === 'AUTO1_PROVIDER_READY') { reply(bridge.providerReady(sender)); return false; }
  if (message?.type === 'AUTO1_PROVIDER_CHECK') { reply(bridge.providerCheck(message, sender)); return false; }
  if (message?.type === 'AUTO1_PROVIDER_WAITING') { reply(bridge.providerWaiting(message, sender)); return false; }
  if (message?.type === 'AUTO1_PROVIDER_PROPERTY') {
    void bridge.providerProperty(message, sender).then(reply, () => reply({accepted: false}));
    return true;
  }
  if (message?.type === 'AUTO1_PROVIDER_CREDENTIAL') {
    void bridge.providerCredential(message, sender).then(reply, () => reply({accepted: false}));
    return true;
  }
  if (message?.type === 'AUTO1_BRIDGE_START') {
    void bridge.start(message, sender).then(reply, () => reply({state: 'ERROR', code: 'BRIDGE_UNAVAILABLE'}));
    return true;
  }
  if (message?.type === 'AUTO1_BRIDGE_CANCEL') reply(bridge.cancel(message, sender));
  if (message?.type === 'AUTO1_BRIDGE_HEARTBEAT') reply(bridge.heartbeat(message, sender));
  return false;
});
// Read-only; no blocking, cookies, response bodies, extraHeaders or request modifications.
// Chrome may omit Authorization. In that case the attempt must time out honestly.
chrome.webRequest.onBeforeSendHeaders.addListener(details => { void bridge.headers(details); },
  {urls: ['https://api.manheim.com/*']}, ['requestHeaders']);
chrome.tabs.onRemoved.addListener(bridge.removed);
chrome.tabs.onUpdated.addListener(bridge.updated);
