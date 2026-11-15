(() => {
  if (window.top !== window || !['https://search.manheim.com', 'https://home.manheim.com'].includes(location.origin)) return;
  let arm = null;
  let stopped = false;
  let busy = false;
  let timer = null;
  let rearmed = false;
  let waitingReported = false;
  const readyDeadline = Date.now() + 5000;
  const stop = () => { stopped = true; clearTimeout(timer); arm = null; };
  const schedule = () => { if (!stopped) timer = setTimeout(tick, 500); };
  async function tick() {
    if (stopped || busy) return;
    busy = true;
    try {
      if (!arm) {
        if (Date.now() >= readyDeadline) { stop(); return; }
        const result = await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_READY'});
        if (stopped) return;
        const expires = Date.parse(result?.expiresAt);
        if (result?.armed !== true || !/^[A-Za-z0-9_-]{32,128}$/.test(result.ticket ?? '')
          || !Number.isFinite(expires) || expires <= Date.now() || expires > Date.now() + 122000) { schedule(); return; }
        arm = {ticket: result.ticket, expires};
      }
      if (Date.now() >= arm.expires) { stop(); return; }
      // Recheck the bound attempt before every DOM read; cancellation/restart does not re-arm it.
      const active = await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_CHECK', ticket: arm.ticket});
      if (stopped) return;
      if (Date.now() >= arm.expires) { stop(); return; }
      if (active?.armed !== true) {
        // One bounded re-arm handles a document-transition race. It cannot switch tickets or extend time.
        if (rearmed) { stop(); return; }
        rearmed = true;
        const refreshed = await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_READY'});
        if (stopped) return;
        const refreshedExpiry = Date.parse(refreshed?.expiresAt);
        if (refreshed?.armed !== true || refreshed.ticket !== arm.ticket || !Number.isFinite(refreshedExpiry)
          || refreshedExpiry > arm.expires || refreshedExpiry <= Date.now()) { stop(); return; }
        arm.expires = refreshedExpiry;
        schedule(); return;
      }
      // Grounded in the existing extension contract. Read exactly this attribute, no other page state.
      const header = document.querySelector('mcom-header');
      const attribute = header?.getAttribute('token');
      // Page-owned JavaScript properties are not reliably visible in this isolated world.
      const token = attribute;
      if (typeof token === 'string' && token.length >= 16 && token.length <= 16000 && /^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
        await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_CREDENTIAL', ticket: arm.ticket, token});
        stop(); return;
      }
      if (header && !waitingReported) {
        waitingReported = true;
        const result = await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_WAITING', ticket: arm.ticket});
        if (stopped) return;
        if (result?.accepted !== true) { stop(); return; }
      }
      if (header && (attribute === null || attribute === undefined || attribute === '')) {
        const result = await chrome.runtime.sendMessage({type: 'AUTO1_PROVIDER_PROPERTY', ticket: arm.ticket});
        if (stopped) return;
        if (result?.accepted !== true || result.completed === true) { stop(); return; }
      }
      schedule();
    } catch { stop(); }
    finally { busy = false; }
  }
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id === chrome.runtime.id && message?.type === 'AUTO1_PROVIDER_STOP' && arm?.ticket === message.ticket) stop();
    return false;
  });
  window.addEventListener('pagehide', stop);
  void tick();
})();
