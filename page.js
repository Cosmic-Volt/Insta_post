// Story Studio – runs in Instagram's own page context (MAIN world).
// Requests made here are identical to the ones Instagram's web app makes, so
// your login session is used. Talks to bridge.js via window.postMessage.
// Every request/response is logged back to the editor (feedback loop).

(() => {
  // Versioned so a newer copy takes over from an older one still running in
  // the tab (e.g. after the extension was reloaded without refreshing).
  const VERSION = '0.9.0';
  if (window.__storyStudioPage === VERSION) return;
  window.__storyStudioPage = VERSION;
  const isCurrent = () => window.__storyStudioPage === VERSION;

  const CONFIGURE_ENDPOINTS = ['/api/v1/media/configure_to_story/']; // verified working

  const ownRequests = new Set(); // our own calls, excluded from the sniffer
  const log = (level, text, data) => window.postMessage({ __ss: 'log', level, text, data }, location.origin);

  const cookie = (name) => (document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]+)')) || [])[1] || '';

  // Use the app id Instagram's own page uses, falling back to the known web id.
  let appId = null;
  function getAppId() {
    if (appId) return appId;
    const html = document.documentElement.innerHTML;
    const m = html.match(/"(?:APP_ID|appId|app_id)"\s*:\s*"(\d{10,})"/) || html.match(/X-IG-App-ID["']?\s*[:,]\s*["'](\d{10,})/i);
    appId = m ? m[1] : '936619743392459';
    return appId;
  }

  const baseHeaders = () => ({
    'X-CSRFToken': cookie('csrftoken'),
    'X-IG-App-ID': getAppId(),
    'X-ASBD-ID': '129477',
    'X-IG-WWW-Claim': sessionStorage.getItem('www-claim-v2') || '0',
    'X-Requested-With': 'XMLHttpRequest',
  });

  async function request(path, opts = {}) {
    const { quiet, ...fetchOpts } = opts;
    ownRequests.add(new URL(path, location.origin).href);
    const res = await fetch(path, {
      credentials: 'include',
      ...fetchOpts,
      headers: { ...baseHeaders(), ...(opts.headers || {}) },
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    let summary;
    if (opts.quiet) summary = json ? '(json, contents hidden)' : '(html)';
    else if (json) summary = JSON.stringify(json).slice(0, 600);
    else {
      const title = (text.match(/<title>\s*([\s\S]*?)\s*<\/title>/i) || [])[1];
      const loggedOut = /class="[^"]*not-logged-in/.test(text);
      summary = `HTML page${title ? ` "${title.replace(/&bull;/g, '•').trim()}"` : ''}${loggedOut ? ' (marked not-logged-in)' : ''}`;
    }
    log(res.ok ? 'info' : 'error', `${opts.method || 'GET'} ${path} → ${res.status}`, summary);
    return { status: res.status, ok: res.ok, json, text };
  }

  const dataUrlToBlob = async (url) => (await fetch(url)).blob();

  // ---------- account ----------

  async function whoami() {
    const userId = cookie('ds_user_id');
    return { ok: true, loggedIn: !!userId, userId, hasCsrf: !!cookie('csrftoken'), version: VERSION };
  }

  async function diagnose() {
    const report = {
      version: VERSION,
      page: location.href,
      appId: getAppId(),
      cookie_csrftoken: !!cookie('csrftoken'),
      cookie_ds_user_id: !!cookie('ds_user_id'),
      www_claim: sessionStorage.getItem('www-claim-v2') ? 'present' : 'missing',
    };
    const checks = [['login_check', '/api/v1/accounts/edit/web_form_data/']];
    for (const kind of ['user', 'hashtag', 'location']) {
      SEARCH_ENDPOINTS[kind].forEach((fn, i) => checks.push([`${kind}_${i}`, fn(kind === 'hashtag' ? 'love' : 'instagram')]));
    }
    checks.push(['music_global', '/api/v1/music/audio_global_search/?query=love']);
    for (const [name, path] of checks) {
      try {
        const r = await request(path, { quiet: true }); // never log response bodies here
        report[name] = `${r.status} ${r.json ? 'json' : 'html'} ${path.split('?')[0]}`;
      } catch (e) {
        report[name] = 'error: ' + (e.message || e);
      }
    }
    report.instagram_uses = [...seenApi].slice(-60);
    return { ok: true, report };
  }

  // ---------- endpoint sniffer (feedback loop) ----------
  // Records which API paths Instagram's own web app calls, so we can switch to
  // whatever it currently uses. Only paths + query *keys* are kept, no values.
  const seenApi = new Set();
  function recordUrl(u) {
    try {
      const url = new URL(u, location.origin);
      if (url.origin !== location.origin || ownRequests.has(url.href)) return;
      if (!/^\/(api|graphql|web|ajax)\b/.test(url.pathname)) return;
      const keys = [...url.searchParams.keys()];
      seenApi.add(url.pathname + (keys.length ? '?' + keys.join('&') : ''));
      if (seenApi.size > 300) seenApi.delete(seenApi.values().next().value);
    } catch {}
  }
  try {
    performance.getEntriesByType('resource').forEach((e) => recordUrl(e.name));
    new PerformanceObserver((list) => list.getEntries().forEach((e) => recordUrl(e.name))).observe({ type: 'resource', buffered: true });
  } catch {}

  // ---------- search ----------

  function mapUser(u) {
    return {
      pk: String(u.pk || u.pk_id || u.id),
      username: u.username,
      full_name: u.full_name,
      pic: u.profile_pic_url,
      verified: !!u.is_verified,
    };
  }

  // Generic parsers: work regardless of which endpoint/shape Instagram returns.
  function walk(obj, visit, seen = new Set()) {
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
    seen.add(obj);
    visit(obj);
    for (const v of Object.values(obj)) walk(v, visit, seen);
  }
  function parseUsers(json) {
    const out = new Map();
    walk(json, (o) => {
      const id = o.pk || o.pk_id || o.id;
      if (typeof o.username === 'string' && id && ('profile_pic_url' in o || 'full_name' in o)) out.set(String(id), mapUser(o));
    });
    return [...out.values()];
  }
  function parseHashtags(json) {
    const out = new Map();
    walk(json, (o) => {
      if (typeof o.name === 'string' && ('media_count' in o || 'search_result_subtitle' in o) && !('username' in o) && !('lat' in o)) {
        out.set(o.name, { name: o.name.replace(/^#/, ''), count: o.media_count || 0 });
      }
    });
    return [...out.values()];
  }
  function parsePlaces(json) {
    const out = new Map();
    walk(json, (o) => {
      const id = o.pk || o.facebook_places_id || o.location_id;
      if (id && typeof o.name === 'string' && ('lat' in o || 'lng' in o || 'address' in o || 'city' in o || 'short_name' in o)) {
        out.set(String(id), { pk: String(id), name: o.name, subtitle: o.address || o.city || '', lat: o.lat, lng: o.lng, address: o.address || '' });
      }
    });
    return [...out.values()];
  }

  // Candidate endpoints per sticker kind, tried in order; the first one that
  // returns results is remembered for the rest of the session.
  // Verified against instagram.com (Nov 2026): user/hashtag search endpoints
  // are blocked for the web client ("useragent mismatch" / 404), so users are
  // resolved by exact username from their profile page and hashtags need no
  // lookup. Places search works.
  const SEARCH_ENDPOINTS = {
    user: [],
    hashtag: [],
    location: [(q) => `/api/v1/fbsearch/places/?query=${q}&count=20`],
  };
  const PARSERS = { user: parseUsers, hashtag: parseHashtags, location: parsePlaces };
  const working = {};

  // Resolve an exact username to its user id by reading the profile page.
  const userCache = new Map();
  async function lookupUsername(username) {
    const key = username.toLowerCase();
    if (userCache.has(key)) return userCache.get(key);
    const res = await fetch(`/${encodeURIComponent(key)}/`, { credentials: 'include' });
    const html = await res.text();
    const id = (html.match(/"profile_id":"(\d+)"/) || html.match(/"profilePage_(\d+)"/) || [])[1];
    log(id ? 'info' : 'error', `GET /${key}/ → ${res.status}`, id ? `user id ${id}` : 'no such user');
    const users = id ? [{ pk: id, username: key, full_name: '', pic: '', verified: false }] : [];
    if (id) userCache.set(key, users);
    return users;
  }

  async function search({ query, kind = 'user' }) {
    const plain = query.replace(/^[@#]/, '').trim();
    const q = encodeURIComponent(plain);
    if (kind === 'hashtag') {
      const name = plain.replace(/[^\p{L}\p{N}_]/gu, '');
      return { ok: true, users: [], hashtags: name ? [{ name, count: 0 }] : [], places: [] };
    }
    const list = SEARCH_ENDPOINTS[kind] || SEARCH_ENDPOINTS.user;
    const order = working[kind] !== undefined ? [working[kind], ...list.keys()].filter((v, i, a) => a.indexOf(v) === i) : [...list.keys()];
    for (const i of order) {
      const r = await request(list[i](q));
      if (!r.json) continue;
      const items = PARSERS[kind](r.json);
      if (!items.length) continue;
      working[kind] = i;
      return { ok: true, users: kind === 'user' ? items : [], hashtags: kind === 'hashtag' ? items : [], places: kind === 'location' ? items : [] };
    }
    if (kind === 'user') {
      if (!/^[a-z0-9._]{1,30}$/i.test(plain)) return { ok: false, error: 'Type an exact Instagram username (letters, numbers, . and _).' };
      const users = await lookupUsername(plain);
      return users.length ? { ok: true, users, hashtags: [], places: [] } : { ok: false, error: `No Instagram account named "${plain}".` };
    }
    return { ok: false, error: `No ${kind} results.` };
  }

  // ---------- Instagram music library (experimental) ----------

  const MUSIC_PRODUCT = 'story_camera_music_overlay_post_capture';

  function collectTracks(obj, out = [], seen = new Set()) {
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return out;
    seen.add(obj);
    const url = obj.progressive_download_url || obj.fast_start_progressive_download_url;
    if (url && (obj.audio_asset_id || obj.id)) {
      out.push(obj);
      return out;
    }
    for (const v of Object.values(obj)) collectTracks(v, out, seen);
    return out;
  }

  function mapTrack(t) {
    return {
      id: String(t.audio_asset_id || t.id),
      cluster: t.audio_cluster_id ? String(t.audio_cluster_id) : '',
      title: t.title || t.song_name || 'Unknown song',
      artist: t.display_artist || t.artist_name || '',
      cover: t.cover_artwork_thumbnail_uri || t.cover_artwork_uri || '',
      url: t.progressive_download_url || t.fast_start_progressive_download_url,
      durationMs: t.duration_in_ms || 0,
      highlightMs: (t.highlight_start_times_in_ms || [])[0] || 0,
      explicit: !!t.is_explicit,
    };
  }

  async function musicSearch({ query, browseSessionId }) {
    const q = encodeURIComponent(query);
    const sid = encodeURIComponent(browseSessionId || '');
    const attempts = [
      () => request(`/api/v1/music/audio_global_search/?query=${q}&browse_session_id=${sid}`),
      () => request(`/api/v1/music/search/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ q: query, product: MUSIC_PRODUCT, browse_session_id: browseSessionId || '', search_session_id: browseSessionId || '' }).toString(),
      }),
      () => request(`/api/v1/music/search/?q=${q}&product=${MUSIC_PRODUCT}&browse_session_id=${sid}`),
    ];
    const statuses = [];
    for (const attempt of attempts) {
      const r = await attempt();
      statuses.push(r.status);
      if (!r.json) continue;
      const seen = new Set();
      const tracks = collectTracks(r.json).map(mapTrack).filter((t) => t.url && !seen.has(t.id) && seen.add(t.id));
      if (tracks.length) return { ok: true, tracks };
    }
    return { ok: false, error: `Instagram returned no music from the web (HTTP ${statuses.join(', ')}).` };
  }

  // ---------- upload + configure ----------

  async function ruploadPhoto(blob, uploadId, w, h, mediaType) {
    const name = `fb_uploader_${uploadId}`;
    return request(`/rupload_igphoto/${name}`, {
      method: 'POST',
      headers: {
        'X-Instagram-Rupload-Params': JSON.stringify({ media_type: mediaType, upload_id: uploadId, upload_media_height: h, upload_media_width: w }),
        'X-Entity-Name': name,
        'X-Entity-Length': String(blob.size),
        'X-Entity-Type': 'image/jpeg',
        Offset: '0',
        'Content-Type': 'image/jpeg',
      },
      body: blob,
    });
  }

  async function ruploadVideo(blob, uploadId, w, h, durationMs) {
    const name = `fb_uploader_${uploadId}`;
    return request(`/rupload_igvideo/${name}`, {
      method: 'POST',
      headers: {
        'X-Instagram-Rupload-Params': JSON.stringify({ media_type: 2, upload_id: uploadId, upload_media_duration_ms: durationMs, upload_media_width: w, upload_media_height: h }),
        'X-Entity-Name': name,
        'X-Entity-Length': String(blob.size),
        'X-Entity-Type': 'video/mp4',
        Offset: '0',
        'Content-Type': 'application/octet-stream',
      },
      body: blob,
    });
  }

  async function configure(fields, query = '') {
    const body = new URLSearchParams(fields).toString();
    let last;
    for (const ep of CONFIGURE_ENDPOINTS) {
      last = await request(ep + query, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      if (last.status !== 404 && last.json) break; // only fall through if endpoint missing
    }
    return last;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const short = (r) => r.json || r.text.slice(0, 300);

  function result(r) {
    if (r?.json?.status === 'ok') {
      const m = r.json.media || {};
      return { ok: true, mediaId: m.id || m.pk, code: m.code };
    }
    return { ok: false, error: r?.json?.message || `HTTP ${r?.status}`, response: r ? short(r) : null };
  }

  async function postPhoto({ image, w, h, fields }) {
    const uploadId = String(Date.now());
    log('info', `Uploading photo (${w}×${h}), upload_id=${uploadId}`);
    const blob = await dataUrlToBlob(image);
    const up = await ruploadPhoto(blob, uploadId, w, h, 1);
    if (!up.ok) return { ok: false, error: `Photo upload failed (${up.status})`, response: short(up) };
    log('info', 'Configuring story…');
    return result(await configure({ ...fields, upload_id: uploadId }));
  }

  async function postVideo({ video, cover, w, h, durationMs, fields }) {
    const uploadId = String(Date.now());
    log('info', `Uploading video (${w}×${h}, ${durationMs} ms), upload_id=${uploadId}`);
    const up = await ruploadVideo(await dataUrlToBlob(video), uploadId, w, h, durationMs);
    if (!up.ok) return { ok: false, error: `Video upload failed (${up.status})`, response: short(up) };

    log('info', 'Uploading cover frame…');
    const cup = await ruploadPhoto(await dataUrlToBlob(cover), uploadId, w, h, 2);
    if (!cup.ok) return { ok: false, error: `Cover upload failed (${cup.status})`, response: short(cup) };

    const length = (durationMs / 1000).toFixed(3);
    const vfields = {
      ...fields,
      upload_id: uploadId,
      length,
      clips: JSON.stringify([{ length: Number(length), source_type: '4' }]),
      poster_frame_index: '0',
      audio_muted: 'false',
      video_result: '',
    };
    for (let attempt = 1; attempt <= 12; attempt++) {
      log('info', `Configuring video story (attempt ${attempt})…`);
      const r = await configure(vfields, '?video=1');
      const msg = (r.json?.message || '').toLowerCase();
      if (r.status === 202 || msg.includes('transcode') || msg.includes('not ready')) {
        await sleep(4000);
        continue;
      }
      return result(r);
    }
    return { ok: false, error: 'Instagram did not finish processing the video in time' };
  }

  // ---------- feed posts (single photo or carousel) ----------
  // Verified Nov 2026: /api/v1/media/configure/ and /api/v1/media/configure_sidecar/
  // exist for the web client.
  async function postFeed({ images, caption = '', location }) {
    const base = Date.now();
    const ids = [];
    for (let i = 0; i < images.length; i++) {
      const im = images[i];
      const uploadId = String(base + i);
      log('info', `Uploading image ${i + 1}/${images.length} (${im.w}×${im.h})`);
      const up = await ruploadPhoto(await dataUrlToBlob(im.image), uploadId, im.w, im.h, 1);
      if (!up.ok) return { ok: false, error: `Image ${i + 1} upload failed (${up.status})`, response: short(up) };
      ids.push(uploadId);
    }
    const locFields = location ? { location: JSON.stringify(location), geotag_enabled: '1' } : {};
    const tagsFor = (im) => (im.usertags?.length ? JSON.stringify({ in: im.usertags }) : undefined);
    let r;
    if (ids.length === 1) {
      log('info', 'Publishing post…');
      const fields = { upload_id: ids[0], caption, source_type: '4', disable_comments: '0', like_and_view_counts_disabled: '0', ...locFields };
      const ut = tagsFor(images[0]);
      if (ut) fields.usertags = ut;
      r = await request('/api/v1/media/configure/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      });
    } else {
      log('info', `Publishing carousel of ${ids.length}…`);
      const body = {
        caption,
        client_sidecar_id: String(base),
        source_type: '4',
        disable_comments: '0',
        like_and_view_counts_disabled: '0',
        children_metadata: ids.map((id, i) => {
          const c = { upload_id: id, source_type: '4' };
          const ut = tagsFor(images[i]);
          if (ut) c.usertags = ut;
          return c;
        }),
        ...locFields,
      };
      r = await request('/api/v1/media/configure_sidecar/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }
    return result(r);
  }

  // ---------- notes (text + optional song) ----------
  // Instagram Notes: <= 60 characters, shown for 24 h in the DM inbox.
  // audience 0 = followers you follow back, 1 = close friends.
  // The song fields are experimental: the web client's accepted shape for a
  // note song isn't documented, so on refusal we retry with the song in the text.
  async function createNote(fields) {
    return request('/api/v1/notes/create_note/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
  }
  const noteOk = (r) => r?.json && (r.json.status === 'ok' || r.json.note);

  async function postNote({ text, audience = 0, track, mentions = [] }) {
    text = String(text || '').trim();
    if (!text && !track) return { ok: false, error: 'Write a note first.' };
    if (text.length > 60) return { ok: false, error: 'A note can be at most 60 characters.' };
    const base = { note_style: '0', audience: String(audience === 1 ? 1 : 0) };
    // @mentions: resolve each exact username to its id (experimental field name).
    const ids = [];
    for (const u of [...new Set(mentions)].slice(0, 5)) {
      const found = await lookupUsername(u);
      if (found.length) ids.push(found[0].pk);
      else log('error', `Skipping @${u}: no such account`);
    }
    if (ids.length) base.mentioned_user_ids = JSON.stringify(ids);
    if (track) {
      log('info', `Posting note with music: ${track.title}`);
      const r = await createNote({
        ...base,
        text,
        audio_asset_id: track.id,
        audio_cluster_id: track.cluster || '',
        music_params: JSON.stringify({ audio_asset_id: track.id, audio_cluster_id: track.cluster || '', progressive_download_url: track.url, title: track.title, display_artist: track.artist, audio_asset_start_time_in_ms: track.highlightMs || 0, overlap_duration_in_ms: 15000 }),
      });
      if (noteOk(r)) return { ok: true, music: true };
      log('error', 'Instagram refused the note song – retrying with the song in the text.', short(r));
      const label = `♫ ${track.title}${track.artist ? ' – ' + track.artist : ''}`;
      const merged = (text ? `${text} ${label}` : label).slice(0, 60);
      const r2 = await createNote({ ...base, text: merged });
      return noteOk(r2) ? { ok: true, music: false, text: merged } : { ok: false, error: r2.json?.message || `HTTP ${r2.status}`, response: short(r2) };
    }
    const r = await createNote({ ...base, text });
    return noteOk(r) ? { ok: true, music: false, text } : { ok: false, error: r.json?.message || `HTTP ${r.status}`, response: short(r) };
  }

  const handlers = { whoami, diagnose, search, musicSearch, postPhoto, postVideo, postFeed, postNote };

  window.addEventListener('message', async (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.__ss !== 'req' || !isCurrent()) return;
    const fn = handlers[m.cmd];
    let res;
    try {
      res = fn ? await fn(m.args || {}) : { ok: false, error: 'Unknown command ' + m.cmd };
    } catch (err) {
      log('error', `${m.cmd} threw: ${err?.message || err}`);
      res = { ok: false, error: String(err?.message || err) };
    }
    window.postMessage({ __ss: 'res', id: m.id, res }, location.origin);
  });

  window.postMessage({ __ss: 'ready' }, location.origin);
})();
