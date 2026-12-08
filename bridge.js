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

  // Inside the phone frame: Instagram's website shows "Mentioned you in their
  // story" in Messages but, unlike the app, offers no "Add to your story".
  // Add that button under each one; the editor turns it into a reshare.
  if (window !== window.top) {
    const MENTION_RE = /^\s*mentioned you in (their|a) story\s*$/i;
    const PROFILE_RE = /^\/([A-Za-z0-9._]{1,30})\/?$/;
    const NOT_USERS = new Set(['direct', 'explore', 'reels', 'stories', 'accounts', 'p', 'reel', 'about', 'legal']);

    const usernameFrom = (href) => {
      const m = (href || '').match(PROFILE_RE);
      return m && !NOT_USERS.has(m[1].toLowerCase()) ? m[1] : '';
    };

    function storyInfo(row) {
      // The story preview: the biggest image in the message row.
      const imgs = [...row.querySelectorAll('img')].filter((i) => i.src && !i.src.startsWith('data:'));
      const img = imgs.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      if (!img || img.clientWidth < 60) return null;
      let storyId = '', username = '';
      for (const a of row.querySelectorAll('a[href]')) {
        const path = new URL(a.href, location.href).pathname;
        const st = path.match(/^\/stories\/([A-Za-z0-9._]+)\/(\d+)/);
        if (st) { username = st[1]; storyId = st[2]; break; }
        username = username || usernameFrom(path);
      }
      // Fall back to the conversation header (other person's username).
      if (!username) {
        for (const a of document.querySelectorAll('header a[href], [role="banner"] a[href], a[href][role="link"]')) {
          const u = usernameFrom(new URL(a.href, location.href).pathname);
          if (u) { username = u; break; }
        }
      }
      return { img, src: img.currentSrc || img.src, storyId, username };
    }

    function makeButton(row) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'biw-add-story';
      b.textContent = 'Add to your story';
      b.style.cssText = 'display:block;width:max-content;align-self:flex-start;margin:6px 0 2px 44px;padding:7px 14px;border:0;border-radius:8px;'
        + 'background:#0095f6;color:#fff;font:600 14px/18px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;';
      b.onclick = (e) => {
        e.preventDefault(); e.stopPropagation();
        const info = storyInfo(row);
        if (!info || b.disabled) return;
        b.disabled = true;
        b.style.opacity = '.7';
        b.textContent = 'Working… (see the message at the top)';
        const done = (res) => {
          b.disabled = false;
          b.style.opacity = '';
          b.textContent = res?.ok ? (res.message || 'Added ✓') : `${res?.message || 'Failed'} – tap to try again`;
          if (!res?.ok) setTimeout(() => (b.textContent = 'Add to your story'), 6000);
        };
        const threadId = (location.pathname.match(/\/direct\/t\/(\d+)/) || [])[1] || '';
        send({ src: info.src, storyId: info.storyId, username: info.username, threadId }, done);
      };
      return b;
    }

    function send(info, done) {
      try {
        chrome.runtime.sendMessage({ type: 'repost-from-page', ...info })
          .then(done, () => done({ ok: false, message: 'Editor not reachable – reload it' }));
      } catch {
        done({ ok: false, message: 'Extension was reloaded – reload this page' });
      }
    }

    // Story viewer (/stories/<user>/<id>/): an "Add to your story" button, like
    // the app shows on stories that mention you.
    const viewerBtn = document.createElement('button');
    viewerBtn.type = 'button';
    viewerBtn.textContent = 'Add to your story';
    viewerBtn.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:84px;transform:translateX(-50%);display:none;'
      + 'padding:9px 18px;border:0;border-radius:999px;background:rgba(255,255,255,.92);color:#000;box-shadow:0 2px 10px rgba(0,0,0,.4);'
      + 'font:600 14px/18px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;';
    const storyFromUrl = () => location.pathname.match(/^\/stories\/([A-Za-z0-9._]+)\/(\d+)/);
    viewerBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const st = storyFromUrl();
      if (!st || viewerBtn.disabled) return;
      // Pause the story while this runs (Instagram pauses on hold/visibility).
      document.querySelectorAll('video').forEach((v) => { try { v.pause(); } catch {} });
      viewerBtn.disabled = true;
      viewerBtn.textContent = 'Working…';
      send({ storyId: st[2], username: st[1], src: '' }, (res) => {
        viewerBtn.disabled = false;
        viewerBtn.textContent = res?.ok ? (res.message || 'Added ✓') : `${res?.message || 'Failed'} – tap to try again`;
        setTimeout(() => (viewerBtn.textContent = 'Add to your story'), 5000);
      });
    }, true);
    ['pointerdown', 'mousedown', 'touchstart'].forEach((t) => viewerBtn.addEventListener(t, (e) => e.stopPropagation(), true));
    let lastPath = '';
    setInterval(() => {
      if (!viewerBtn.isConnected && document.body) document.body.appendChild(viewerBtn);
      if (location.pathname === lastPath) return;
      lastPath = location.pathname;
      const st = storyFromUrl();
      viewerBtn.style.display = st ? 'block' : 'none';
      if (!viewerBtn.disabled) viewerBtn.textContent = 'Add to your story';
    }, 400);

    function scan() {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (MENTION_RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
      });
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const label = n.parentElement;
        if (!label) continue;
        // Climb to the message row that also holds the story preview.
        let row = label.parentElement;
        for (let i = 0; row && i < 8 && !storyInfo(row); i++) row = row.parentElement;
        if (!row || row === document.body || row.querySelector('.biw-add-story')) continue;
        const info = storyInfo(row);
        // Put the button right under the story preview.
        let anchor = info.img;
        while (anchor.parentElement && anchor.parentElement !== row && !anchor.parentElement.contains(label)) anchor = anchor.parentElement;
        anchor.insertAdjacentElement('afterend', makeButton(row));
      }
    }

    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => { queued = false; scan(); }, 300);
    }).observe(document.documentElement, { childList: true, subtree: true });
    scan();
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
