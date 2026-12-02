// Better Instagram Website – content script (isolated world) on www.instagram.com.
// Relays commands from the extension to page.js, which runs inside
// Instagram's own page context so requests use your logged-in session.

(() => {
  if (window.__storyStudioBridge) return;
  window.__storyStudioBridge = true;

  const pending = new Map();
  let seq = 0;

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window || !m || typeof m.__ss !== 'string') return;
    if (m.__ss === 'res' && pending.has(m.id)) {
      pending.get(m.id)(m.res);
      pending.delete(m.id);
    } else if (m.__ss === 'log') {
      try { chrome.runtime.sendMessage({ type: 'log', level: m.level, text: m.text, data: m.data }); } catch {}
    }
  });

  function toPage(cmd, args) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${++seq}`;
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ok: false, error: 'Instagram page script did not answer. Reload the instagram.com tab and try again.' });
      }, 10 * 60 * 1000);
      pending.set(id, (res) => { clearTimeout(timer); resolve(res); });
      window.postMessage({ __ss: 'req', id, cmd, args }, location.origin);
    });
  }

  // Inside Better Instagram Website's phone frame: tell the extension this frame can be
  // used for Instagram requests (only if this session is logged in).
  if (window !== window.top) {
    const loggedIn = /(?:^|; )ds_user_id=/.test(document.cookie);
    try { chrome.runtime.sendMessage({ type: 'frame-ready', loggedIn }); } catch {}
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.cmd === 'ping') {
      sendResponse({ pong: true });
      return false;
    }
    if (!msg?.cmd) return false;
    toPage(msg.cmd, msg.args || {}).then(sendResponse);
    return true;
  });
})();
