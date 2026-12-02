// Better Instagram Website – launcher button on www.instagram.com.
// A small button in the bottom-left corner, just right of Instagram's sidebar
// (desktop) or above the bottom tab bar (mobile) – a spot Instagram leaves
// empty. Click it to open the Better Instagram Website editor. Lives in a closed Shadow
// DOM so styles never leak either way, and steps aside while Instagram shows
// a dialog or full-screen video.

(() => {
  if (window !== window.top || window.__storyStudioLauncher) return;
  window.__storyStudioLauncher = true;

  const HAS_EXT = !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);
  const EDITOR = HAS_EXT ? chrome.runtime.getURL('editor.html') : '';

  const host = document.createElement('div');
  host.id = 'story-studio-launcher';
  // Instagram's fixed UI uses z-index 1–2; dialogs hide the button anyway.
  host.style.cssText = 'position:fixed;z-index:3;left:0;bottom:0;width:0;height:0;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      a {
        position: fixed; left: var(--l); bottom: var(--b);
        display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px 0 12px;
        border-radius: 12px; text-decoration: none; cursor: pointer;
        font: 500 14px/20px "Google Sans Text", Roboto, "Segoe UI", system-ui, sans-serif; letter-spacing: .01em;
        color: #31004a; background: linear-gradient(135deg, #f9d8ff, #ffd9df);
        box-shadow: 0 1px 3px rgba(0,0,0,.3), 0 4px 8px 3px rgba(0,0,0,.12);
        transition: box-shadow .2s, transform .1s, opacity .2s;
      }
      a:hover { box-shadow: 0 2px 3px rgba(0,0,0,.3), 0 6px 10px 4px rgba(0,0,0,.15); }
      a:active { transform: scale(.97); }
      a:focus-visible { outline: 3px solid #7d4a92; outline-offset: 2px; }
      a.hidden { opacity: 0; pointer-events: none; }
      svg { width: 20px; height: 20px; fill: currentColor; flex: none; }
      @media (max-width: 767px) { a { padding: 0; width: 44px; height: 44px; justify-content: center; } .t { display: none; } }
    </style>
    <a target="_blank" rel="noopener" aria-label="Open Better Instagram Website" title="Open Better Instagram Website">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z"/></svg>
      <span class="t">Better Instagram Website</span>
    </a>`;
  const btn = root.querySelector('a');
  // Set after parsing so the markup above stays a static string.
  if (EDITOR) btn.href = EDITOR;

  // Bottom-left: desktop sidebar is 72px wide → sit 16px to its right.
  // Mobile: bottom tab bar is 50px tall → sit 16px above it.
  function place() {
    const mobile = innerWidth < 768;
    btn.style.setProperty('--l', mobile ? '16px' : '88px');
    btn.style.setProperty('--b', mobile ? '66px' : '24px');
  }

  // Prefer the background (focuses an already-open editor tab); if that
  // fails for any reason the link's own href opens the editor directly.
  btn.addEventListener('click', async (e) => {
    if (!HAS_EXT) return;
    e.preventDefault();
    try {
      const r = await chrome.runtime.sendMessage({ to: 'bg', cmd: 'openEditor' });
      if (r?.ok) return;
    } catch {}
    try {
      window.open(EDITOR, '_blank', 'noopener');
    } catch {
      btn.title = 'Better Instagram Website was updated – refresh this page';
    }
  });

  function dialogOpen() {
    return [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].some((d) => {
      const r = d.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== 'hidden';
    });
  }
  function update() {
    const path = location.pathname;
    // DMs: the chat list runs down the bottom-left; mobile Reels: action column.
    const hide = dialogOpen() || !!document.fullscreenElement || path.startsWith('/direct/')
      || (innerWidth < 768 && /^\/reels?\//.test(path));
    btn.classList.toggle('hidden', hide);
    btn.tabIndex = hide ? -1 : 0;
  }

  function mount() {
    if (!document.body) return requestAnimationFrame(mount);
    document.documentElement.appendChild(host);
    place();
    update();
  }
  mount();

  addEventListener('resize', () => { place(); update(); }, { passive: true });
  document.addEventListener('fullscreenchange', update);
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!host.isConnected) document.documentElement.appendChild(host);
      update();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
