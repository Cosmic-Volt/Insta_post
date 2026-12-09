// Better Instagram Website – runs in Instagram's own page context (MAIN world).
// Requests made here are identical to the ones Instagram's web app makes, so
// your login session is used. Talks to bridge.js via window.postMessage.
// Every request/response is logged back to the editor (feedback loop).

(() => {
  // Versioned so a newer copy takes over from an older one still running in
  // the tab (e.g. after the extension was reloaded without refreshing).
  const VERSION = '0.10.5';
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

  // ---------- CSRF token ----------
  // Instagram rejects POSTs whose X-CSRFToken doesn't match the session. Inside
  // the embedded phone frame the readable cookie can be stale, missing or
  // duplicated (several csrftoken cookies), so gather every candidate and,
  // after a "CSRF token missing or incorrect" reply, retry with the others.
  const allCookies = (name) => [...document.cookie.matchAll(new RegExp('(?:^|; )' + name + '=([^;]+)', 'g'))].map((m) => m[1]);
  const tokenFromHtml = (html) => (html.match(/"csrf_token"\s*:\s*"([^"]+)"/) || html.match(/"csrftoken"\s*:\s*"([^"]+)"/) || [])[1] || '';
  let goodToken = '';
  function csrfCandidates() {
    const list = [goodToken, ...allCookies('csrftoken').reverse(), tokenFromHtml(document.documentElement.innerHTML)];
    return list.filter((t, i) => t && list.indexOf(t) === i);
  }
  async function freshCsrfCandidates() {
    // Loading a page makes Instagram (re)issue the csrftoken cookie and embeds the token in the HTML.
    try {
      const html = await (await fetch('/', { credentials: 'include', cache: 'no-store' })).text();
      const list = [tokenFromHtml(html), ...allCookies('csrftoken').reverse()];
      return list.filter((t, i) => t && list.indexOf(t) === i);
    } catch {
      return [];
    }
  }
  const isCsrfFail = (status, json) => status === 403 && /csrf/i.test(json?.message || '');

  const baseHeaders = () => ({
    'X-CSRFToken': csrfCandidates()[0] || '',
    'X-IG-App-ID': getAppId(),
    'X-ASBD-ID': '129477',
    'X-IG-WWW-Claim': sessionStorage.getItem('www-claim-v2') || '0',
    'X-Requested-With': 'XMLHttpRequest',
  });

  async function request(path, opts = {}) {
    const { quiet, ...fetchOpts } = opts;
    ownRequests.add(new URL(path, location.origin).href);
    const send = async (token) => {
      const headers = { ...baseHeaders(), ...(opts.headers || {}) };
      if (token) headers['X-CSRFToken'] = token;
      const r = await fetch(path, { credentials: 'include', ...fetchOpts, headers });
      const t = await r.text();
      let j = null;
      try { j = JSON.parse(t); } catch {}
      return { res: r, text: t, json: j, token: headers['X-CSRFToken'] };
    };
    let { res, text, json, token } = await send();
    const isPost = (opts.method || 'GET').toUpperCase() !== 'GET';
    if (isPost && isCsrfFail(res.status, json)) {
      const tried = new Set([token]);
      const cookieCount = allCookies('csrftoken').length;
      log('info', `${opts.method} ${path} → 403 CSRF; retrying with other tokens (${cookieCount} csrftoken cookie(s) visible)`);
      for (const getList of [async () => csrfCandidates(), freshCsrfCandidates]) {
        for (const t of await getList()) {
          if (tried.has(t)) continue;
          tried.add(t);
          ({ res, text, json, token } = await send(t));
          if (!isCsrfFail(res.status, json)) break;
        }
        if (!isCsrfFail(res.status, json)) break;
      }
    }
    if (isPost && res.ok) goodToken = token;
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
      // Did Instagram keep a tappable link? (it silently drops unsupported fields)
      const linkKept = !!((m.story_link_stickers || []).length || (m.story_cta || []).length || (m.link_sticker || m.story_link_sticker));
      return { ok: true, mediaId: m.id || m.pk, code: m.code, linkKept };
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

  // ---------- stories you're tagged in ----------
  // When someone mentions you in their story, Instagram sends you a direct
  // message of type reel_share / mention carrying the story. The activity feed
  // also lists "mentioned you in their story"; it is used as a fallback.

  const best = (list) => (list || []).slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0];
  // The song on a story (music sticker), with the part of it the story plays.
  function storyMusic(media) {
    const holders = [...(media.story_music_stickers || []), media.music_metadata?.music_info, media.clips_metadata?.music_info].filter(Boolean);
    for (const h of holders) {
      const t = collectTracks(h)[0];
      if (!t) continue;
      let startMs = null, lengthMs = null;
      walk(h, (o) => {
        if (startMs == null && typeof o.audio_asset_start_time_in_ms === 'number') startMs = o.audio_asset_start_time_in_ms;
        if (lengthMs == null && typeof o.overlap_duration_in_ms === 'number') lengthMs = o.overlap_duration_in_ms;
      });
      const track = mapTrack(t);
      return { ...track, highlightMs: startMs ?? track.highlightMs, lengthMs: lengthMs || 15000 };
    }
    return null;
  }

  function mapMention(media, owner, sentAt) {
    const img = best(media.image_versions2?.candidates);
    const vid = best(media.video_versions);
    const now = Date.now() / 1000;
    const takenAt = media.taken_at || sentAt || 0;
    const expiresAt = media.expiring_at || (takenAt ? takenAt + 86400 : 0);
    return {
      id: String(media.pk || media.id || '').split('_')[0],
      userId: String(owner.pk || owner.pk_id || owner.id || ''),
      username: owner.username || '',
      pic: owner.profile_pic_url || '',
      takenAt,
      expired: !!expiresAt && expiresAt < now,
      isVideo: media.media_type === 2 || !!vid,
      imageUrl: img?.url || '',
      videoUrl: vid?.url || '',
      width: media.original_width || img?.width || 0,
      height: media.original_height || img?.height || 0,
      music: storyMusic(media),
      // The original video file (has the poster's own audio baked in).
      videoWidth: vid?.width || media.original_width || 0,
      videoHeight: vid?.height || media.original_height || 0,
      durationMs: Math.round((media.video_duration || 0) * 1000),
    };
  }

  // Someone's live stories, full size (used when a mention in Messages isn't
  // in the inbox list). mentionsMe marks stories that mention you.
  async function reelMedia(id) {
    const r = await request(`/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(id)}`, { quiet: true });
    if (!r.json || r.json.status === 'fail') return { ok: false, error: `Instagram refused the story lookup (HTTP ${r.status}${r.json?.message ? ', ' + r.json.message : ''})` };
    return { ok: true, reel: r.json.reels?.[id] || (r.json.reels_media || [])[0] || {} };
  }

  async function userStories({ userId, username }) {
    let id = String(userId || '');
    if (!id && username) id = (await userInfo({ username }))?.userId || '';
    if (!id) return { ok: false, error: `Couldn't find @${username}.` };
    const me = cookie('ds_user_id');
    const rm = await reelMedia(id);
    if (!rm.ok) return rm;
    const reel = rm.reel;
    const owner = { ...(reel.user || {}), pk: id, username: reel.user?.username || username };
    const items = (reel.items || []).map((media) => {
      let mentionsMe = false;
      walk(media.reel_mentions || [], (o) => { if (String(o.user?.pk || o.user?.pk_id || o.user_id || '') === me) mentionsMe = true; });
      return { ...mapMention(media, owner, media.taken_at), mentionsMe };
    });
    log('info', `@${owner.username} has ${items.length} live stor${items.length === 1 ? 'y' : 'ies'} (${items.filter((i) => i.mentionsMe).length} mention you)`);
    return { ok: true, items };
  }

  // One specific story (from a button in Messages or the story viewer), found
  // in this order: what Instagram's own page already loaded (capture.js),
  // the chat it was sent in, the owner's live stories.
  const fileOf = (u) => { try { return new URL(u, location.href).pathname.split('/').pop(); } catch { return ''; } };
  const rawId = (m) => String(m.pk || m.id || '').split('_')[0];
  function mentionsUser(media, me) {
    let yes = false;
    walk(media.reel_mentions || media.story_bloks_stickers || [], (o) => {
      if (String(o.user?.pk || o.user?.pk_id || o.user?.id || o.user_id || '') === me) yes = true;
    });
    return yes;
  }

  async function findStory({ storyId, src, username, threadId }) {
    const me = cookie('ds_user_id');
    const want = src && !src.startsWith('blob:') ? fileOf(src) : '';
    const user = String(username || '').toLowerCase();
    const tried = [];
    const best = (list) => {
      let hit = null, score = 0;
      for (const m of list) {
        let s = 0;
        if (storyId && rawId(m) === storyId) s = 3;
        else if (want && (m.image_versions2?.candidates || []).some((c) => fileOf(c.url) === want)) s = 2;
        else if (!storyId && !want && user && (m.user?.username || '').toLowerCase() === user && mentionsUser(m, me)) s = 1;
        if (s > score || (s && s === score && (m.taken_at || 0) > (hit.taken_at || 0))) { hit = m; score = s; }
      }
      return hit;
    };

    const captured = [...(window.__biwCapture?.media.values() || [])];
    let hit = best(captured);
    tried.push(`page data: ${captured.length} items`);

    if (!hit && threadId && /^\d+$/.test(threadId)) {
      const r = await request(`/api/v1/direct_v2/threads/${threadId}/?limit=40`, { quiet: true });
      const list = [];
      walk(r.json, (o) => { if (o.reel_share?.media) list.push(o.reel_share.media); });
      hit = best(list);
      tried.push(`chat: HTTP ${r.status}, ${list.length} stories`);
    }

    let ownerId = '';
    if (!hit && user) {
      ownerId = (await userInfo({ username: user }))?.userId || '';
      if (ownerId) {
        const rm = await reelMedia(ownerId);
        if (rm.ok) {
          const items = rm.reel.items || [];
          // Their story that mentions you, if the picture can't be matched.
          hit = best(items) || items.filter((m) => mentionsUser(m, me)).sort((a, b) => b.taken_at - a.taken_at)[0] || (items.length === 1 ? items[0] : null);
          tried.push(`their stories: ${items.length}`);
        } else tried.push(rm.error);
      } else tried.push(`couldn't look up @${user}`);
    }

    log(hit ? 'info' : 'error', `Find story: ${hit ? 'found' : 'not found'} (${tried.join('; ')})`);
    if (!hit) return { ok: false, error: "Couldn't get the original story file. Tap the story to open it, then press Add to your story there.", tried };
    const owner = hit.user || { pk: ownerId, username: user };
    return { ok: true, item: mapMention(hit, { ...owner, username: owner.username || user }, hit.taken_at) };
  }

  // Profile picture + id for a username (for the reshare card header).
  async function userInfo({ username }) {
    const key = String(username || '').toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(key)) return { ok: false, error: 'Bad username' };
    const r = await request(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(key)}`, { quiet: true });
    const u = r.json?.data?.user;
    if (u) return { ok: true, userId: String(u.id || u.pk || ''), username: u.username || key, pic: u.profile_pic_url_hd || u.profile_pic_url || '' };
    // Fallback: the profile page itself.
    const res = await fetch(`/${encodeURIComponent(key)}/`, { credentials: 'include' });
    const html = await res.text();
    const unesc = (s) => { try { return s ? JSON.parse(`"${s}"`) : ''; } catch { return ''; } };
    const pic = unesc((html.match(/"profile_pic_url_hd":"([^"]+)"/) || html.match(/"profile_pic_url":"([^"]+)"/) || [])[1])
      || ((html.match(/<meta property="og:image" content="([^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&');
    const id = (html.match(/"profile_id":"(\d+)"/) || html.match(/"profilePage_(\d+)"/) || [])[1] || '';
    log(pic ? 'info' : 'error', `Profile picture for @${key}: ${pic ? 'found' : 'not found'} (HTTP ${r.status}, ${res.status})`);
    return pic || id ? { ok: true, userId: id, username: key, pic } : { ok: false, error: 'Profile not found' };
  }

  async function mentionsFromInbox(me) {
    const r = await request('/api/v1/direct_v2/inbox/?persistentBadging=true&folder=&limit=40&thread_message_limit=20', { quiet: true });
    if (!r.json) return { status: r.status, items: [] };
    const items = [];
    walk(r.json, (o) => {
      const rs = o.reel_share;
      if (o.item_type !== 'reel_share' || !rs || rs.type !== 'mention' || !rs.media) return;
      if (String(o.user_id) === me) return; // a mention you sent to someone else
      if (rs.mentioned_user_id && String(rs.mentioned_user_id) !== me) return;
      const ts = o.timestamp ? Math.floor(Number(o.timestamp) / 1e6) : 0; // microseconds
      items.push(mapMention(rs.media, rs.media.user || { pk: o.user_id }, ts));
    });
    return { status: r.status, items };
  }

  async function mentionsFromActivity() {
    const r = await request('/api/v1/news/inbox/', { quiet: true });
    if (!r.json) return { status: r.status, items: [] };
    const found = [];
    walk(r.json, (o) => {
      const a = o.args;
      if (!a || typeof a.text !== 'string' || !/mentioned you in (their|a) story/i.test(a.text)) return;
      const m = (a.media || [])[0];
      if (!m) return;
      found.push({ storyId: String(m.id || '').split('_')[0], userId: String(a.profile_id || ''), username: a.profile_name || '', thumb: m.image || '', ts: Math.floor(a.timestamp || 0) });
    });
    if (!found.length) return { status: r.status, items: [] };
    // Look the stories up in their owners' current reels for full-size media.
    const ids = [...new Set(found.map((f) => f.userId).filter(Boolean))];
    const full = new Map();
    if (ids.length) {
      const rr = await request(`/api/v1/feed/reels_media/?${ids.map((id) => 'reel_ids=' + id).join('&')}`, { quiet: true });
      walk(rr.json, (o) => {
        if ((o.image_versions2 || o.video_versions) && (o.pk || o.id)) full.set(String(o.pk || o.id).split('_')[0], o);
      });
    }
    const items = found.map((f) => {
      const media = full.get(f.storyId);
      if (media) return mapMention(media, media.user || { pk: f.userId, username: f.username }, f.ts);
      return { id: f.storyId, userId: f.userId, username: f.username, pic: '', takenAt: f.ts, expired: f.ts && f.ts + 86400 < Date.now() / 1000, isVideo: false, imageUrl: f.thumb, videoUrl: '', width: 0, height: 0, lowRes: true };
    });
    return { status: r.status, items };
  }

  async function storyMentions() {
    const me = cookie('ds_user_id');
    if (!me) return { ok: false, error: 'Not logged in to Instagram.' };
    const statuses = [];
    let items = [];
    for (const source of [mentionsFromInbox, mentionsFromActivity]) {
      try {
        const r = await source(me);
        statuses.push(r.status);
        items.push(...r.items);
      } catch (e) {
        statuses.push(String(e?.message || e));
      }
      if (items.some((m) => !m.lowRes)) break;
    }
    const seen = new Map();
    for (const m of items) if (m.imageUrl && m.username && (!seen.has(m.id) || seen.get(m.id).lowRes)) seen.set(m.id, m);
    items = [...seen.values()].sort((a, b) => b.takenAt - a.takenAt);
    log('info', `Found ${items.length} stor${items.length === 1 ? 'y' : 'ies'} mentioning you (HTTP ${statuses.join(', ')})`);
    return { ok: true, items };
  }

  const handlers = { whoami, diagnose, search, musicSearch, postPhoto, postVideo, postFeed, storyMentions, userInfo, userStories, findStory };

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
