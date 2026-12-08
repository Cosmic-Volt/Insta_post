// Better Instagram Website – runs at document_start in Instagram's own page
// context (MAIN world). Keeps the story/post media that Instagram's own web
// app loads (its API and GraphQL responses, and the data embedded in the
// page), so a story you can see can be reposted exactly – without the
// extension having to call Instagram's private endpoints itself.
// Only media details are kept, in memory, in this tab; nothing is sent anywhere.
(() => {
  if (window.__biwCapture) return;
  const media = new Map(); // story/post id -> raw media object
  window.__biwCapture = { media };

  const idOf = (o) => String(o.pk || o.id || '').split('_')[0];
  function keep(o) {
    if (!o || typeof o !== 'object' || !(o.video_versions || o.image_versions2) || !o.taken_at) return;
    const id = idOf(o);
    if (!id) return;
    // Prefer the most complete copy (with video and owner).
    const old = media.get(id);
    if (!old || (!old.video_versions && o.video_versions) || (!old.user && o.user)) media.set(id, o);
    if (media.size > 600) media.delete(media.keys().next().value);
  }
  function walk(o, seen = new Set(), depth = 0) {
    if (!o || typeof o !== 'object' || seen.has(o) || depth > 40) return;
    seen.add(o);
    keep(o);
    for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v, seen, depth + 1);
  }
  // Instagram replies may be one JSON value, several on separate lines, or
  // prefixed with "for (;;);".
  function scanText(text) {
    if (!text || text.length > 20e6 || !/image_versions2|video_versions/.test(text)) return;
    const body = text.replace(/^for \(;;\);/, '');
    try { walk(JSON.parse(body)); return; } catch {}
    for (const line of body.split('\n')) {
      const t = line.trim();
      if (t.startsWith('{') || t.startsWith('[')) { try { walk(JSON.parse(t)); } catch {} }
    }
  }
  const wanted = (url) => {
    try {
      const u = new URL(url, location.href);
      return u.origin === location.origin && /^\/(api|graphql)\b/.test(u.pathname);
    } catch { return false; }
  };

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const p = origFetch.apply(this, arguments);
    try {
      const url = typeof input === 'string' ? input : input?.url;
      if (wanted(url)) p.then((res) => res.clone().text().then(scanText)).catch(() => {});
    } catch {}
    return p;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (wanted(url)) {
      this.addEventListener('load', () => {
        try {
          if (this.responseType === '' || this.responseType === 'text') scanText(this.responseText);
          else if (this.responseType === 'json') walk(this.response);
        } catch {}
      });
    }
    return origOpen.apply(this, arguments);
  };

  // Data embedded in the page when it first loads.
  function scanPage() {
    document.querySelectorAll('script[type="application/json"]').forEach((s) => {
      if (!s.__biwSeen) { s.__biwSeen = true; scanText(s.textContent); }
    });
  }
  document.addEventListener('DOMContentLoaded', scanPage);
  setInterval(scanPage, 3000);
})();
