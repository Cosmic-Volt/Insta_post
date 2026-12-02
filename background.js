// Better Instagram Website – service worker.
// - Opens the editor tab.
// - Lets the editor embed instagram.com in its phone frame (removes the
//   frame-blocking headers, only for frames inside Better Instagram Website's own tab).
// - Relays editor commands to the Instagram page script, preferring the
//   embedded phone frame and falling back to a regular instagram.com tab.

const IG_URL = 'https://www.instagram.com/';

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('editor.html') });
});

// ---------------------------------------------------------------- phone frame

const ruleIds = (tabId) => [(tabId % 100000) * 10 + 1, (tabId % 100000) * 10 + 2];

// The Instagram view identifies as a Samsung Galaxy Tab S9 so Instagram serves its
// mobile website, which has features the desktop site lacks (notes with music,
// the story camera). The "Mobile" token is kept on purpose: without it Instagram
// treats the tablet as a desktop and serves the desktop site again.
// Only requests from Better Instagram Website's own tab are changed.
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

async function enablePhone(tabId) {
  const [id, uaId] = ruleIds(tabId);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id, uaId],
    addRules: [{
      id: uaId,
      priority: 1,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'user-agent', operation: 'set', value: MOBILE_UA }] },
      condition: { requestDomains: ['instagram.com'], resourceTypes: ['sub_frame', 'xmlhttprequest', 'script', 'other'], tabIds: [tabId] },
    }, {
      id,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        responseHeaders: [
          { header: 'x-frame-options', operation: 'remove' },
          { header: 'content-security-policy', operation: 'remove' },
        ],
      },
      // Only frames inside this Better Instagram Website tab are affected.
      condition: { requestDomains: ['instagram.com'], resourceTypes: ['sub_frame'], tabIds: [tabId] },
    }],
  });
}

chrome.tabs.onRemoved.addListener((tabId) => {
  frames.delete(tabId);
  chrome.storage.session.remove(`frame_${tabId}`);
  chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ruleIds(tabId) }).catch(() => {});
});

// Embedded Instagram frames announce themselves: tabId -> { frameId, loggedIn }
const frames = new Map();
const EDITOR_URL = chrome.runtime.getURL('editor.html');

// ---------------------------------------------------------------- IG tab fallback

function waitForComplete(tabId) {
  return new Promise((resolve) => {
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId, (t) => {
      if (t && t.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    });
  });
}

async function ping(tabId) {
  try {
    const r = await chrome.tabs.sendMessage(tabId, { cmd: 'ping' }, { frameId: 0 });
    return r && r.pong;
  } catch {
    return false;
  }
}

let verifiedTabId = null;

async function getIgTab() {
  let [tab] = await chrome.tabs.query({ url: 'https://www.instagram.com/*' });
  if (!tab) tab = await chrome.tabs.create({ url: IG_URL, active: false });
  await waitForComplete(tab.id);
  if (!(await ping(tab.id))) {
    // Tab was open before the extension was installed/reloaded: inject now.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['page.js'], world: 'MAIN' });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] });
  }
  if (verifiedTabId !== tab.id) {
    // An older copy of page.js may still be answering; refresh if versions differ.
    const want = chrome.runtime.getManifest().version;
    let got = null;
    try { got = (await chrome.tabs.sendMessage(tab.id, { cmd: 'whoami' }, { frameId: 0 }))?.version; } catch {}
    if (got !== want) {
      await chrome.tabs.reload(tab.id);
      await new Promise((r) => setTimeout(r, 500));
      await waitForComplete(tab.id);
      await new Promise((r) => setTimeout(r, 1500));
    }
    verifiedTabId = tab.id;
  }
  return { tabId: tab.id, frameId: 0, via: 'tab' };
}

async function getTarget(editorTabId) {
  // The service worker can restart, so the frame map is mirrored in session storage.
  let f = frames.get(editorTabId);
  if (!f && editorTabId != null) {
    f = (await chrome.storage.session.get(`frame_${editorTabId}`))[`frame_${editorTabId}`];
    if (f) frames.set(editorTabId, f);
  }
  if (f && f.loggedIn) return { tabId: editorTabId, frameId: f.frameId, via: 'phone' };
  return getIgTab();
}

// ---------------------------------------------------------------- messages

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Bridge inside the editor's embedded Instagram frame.
  if (msg?.type === 'frame-ready' && sender.tab && sender.frameId > 0 && sender.tab.url?.startsWith(EDITOR_URL)) {
    const f = { frameId: sender.frameId, loggedIn: !!msg.loggedIn };
    frames.set(sender.tab.id, f);
    chrome.storage.session.set({ [`frame_${sender.tab.id}`]: f });
    // Extension pages only receive runtime messages; the editor filters by tabId.
    chrome.runtime.sendMessage({ type: 'phone-status', tabId: sender.tab.id, loggedIn: !!msg.loggedIn }).catch(() => {});
    return false;
  }

  // Launcher on instagram.com: focus an open editor tab, or open one next to it.
  if (msg?.to === 'bg' && msg.cmd === 'openEditor') {
    (async () => {
      // URL match patterns don't support chrome-extension://, so filter manually
      // (an extension can always see the URLs of its own pages).
      const existing = (await chrome.tabs.query({})).find((t) => (t.url || t.pendingUrl || '').startsWith(EDITOR_URL));
      if (existing) {
        await chrome.tabs.update(existing.id, { active: true });
        await chrome.windows.update(existing.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url: EDITOR_URL, index: (sender.tab?.index ?? -1) + 1, windowId: sender.tab?.windowId });
      }
      sendResponse({ ok: true });
    })().catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }

  if (msg?.to === 'bg' && msg.cmd === 'enablePhone') {
    const tabId = msg.args?.tabId ?? sender.tab?.id;
    if (!Number.isInteger(tabId)) {
      sendResponse({ ok: false, error: 'Missing editor tab ID' });
      return false;
    }
    enablePhone(tabId).then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }

  if (msg?.to !== 'ig') return false;
  (async () => {
    try {
      const t = await getTarget(sender.tab?.id);
      const res = await chrome.tabs.sendMessage(t.tabId, { cmd: msg.cmd, args: msg.args }, { frameId: t.frameId });
      sendResponse(res ? { ...res, via: t.via } : { ok: false, error: 'No response from Instagram' });
    } catch (e) {
      sendResponse({ ok: false, error: String(e?.message || e) });
    }
  })();
  return true;
});
