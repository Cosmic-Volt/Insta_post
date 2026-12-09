// Better Instagram Website – editor.
'use strict';

let W = 1080, H = 1920;             // current canvas size (story 9:16 or post aspect)
const VW = 720, VH = 1280;          // video story resolution (lighter to record live)
const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const state = {
  img: null,
  fit: 'cover',
  zoom: 1,
  offX: 0, offY: 0,          // pan, as fraction of canvas size
  bgColor: '#111111',
  repost: null,              // reshared story: {username, userId, avatar, box}
  stickers: [],             // {type,label,data,x,y,scale,rot,style,box}
  strokes: [],               // freehand drawing: {color,w,hl,pts:[{x,y}]}
  drawing: false,            // draw mode on/off
  selected: -1,
  tab: 'mention',
  music: null,               // chosen music, see setMusic()
  overlay: true,             // show Instagram chrome on the preview
  mode: 'story',             // 'story' | 'post'
  browseSession: crypto.randomUUID(),
  busy: false,
};

// ---------------------------------------------------------------- bridge

const IS_EXT = !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);

async function call(cmd, args = {}) {
  if (!IS_EXT) return mockCall(cmd, args);
  try {
    return await chrome.runtime.sendMessage({ to: 'ig', cmd, args });
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// Preview mode (page opened outside the extension) – lets the UI be tested.
async function mockCall(cmd, { query } = {}) {
  await new Promise((r) => setTimeout(r, 150));
  if (cmd === 'whoami') return { ok: true, loggedIn: true, userId: 'preview' };
  if (cmd === 'diagnose') return { ok: true, report: { preview: true } };
  if (cmd === 'search') {
    const q = (query || 'user').toLowerCase().replace(/[^a-z0-9_.]/g, '');
    return {
      ok: true,
      users: [1, 2, 3].map((i) => ({ pk: String(1000 + i), username: `${q}${i}`, full_name: `Preview ${i}`, pic: '', verified: i === 1 })),
      hashtags: [1, 2, 3].map((i) => ({ name: `${q}${i}`, count: i * 1234 })),
      places: [1, 2].map((i) => ({ pk: String(2000 + i), name: `${q} place ${i}`, subtitle: 'Preview city', lat: 28.2, lng: 83.9, address: '' })),
    };
  }
  if (cmd === 'musicSearch') {
    return {
      ok: true,
      tracks: [1, 2, 3].map((i) => ({
        id: String(3000 + i), cluster: String(4000 + i), title: `${query} song ${i}`, artist: `Artist ${i}`,
        cover: '', url: 'preview', durationMs: 30000, highlightMs: 5000, explicit: i === 3,
      })),
    };
  }
  if (cmd === 'storyMentions') {
    const now = Date.now() / 1000;
    const shot = (c1, c2) => {
      const c = document.createElement('canvas'); c.width = 360; c.height = 640;
      const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 360, 640);
      g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 360, 640);
      return c.toDataURL('image/jpeg');
    };
    return {
      ok: true,
      items: [
        { id: '1', userId: '1001', username: 'friend.one', pic: shot('#feda75', '#d62976'), takenAt: now - 3600, expired: false, isVideo: false, imageUrl: shot('#ff9a8b', '#7f5af0') },
        { id: '2', userId: '1002', username: 'friend.two', pic: '', takenAt: now - 5 * 3600, expired: false, isVideo: true, imageUrl: shot('#43cea2', '#185a9d'),
          music: { id: '3001', cluster: '4001', title: 'No. 1 Party Anthem', artist: 'Arctic Monkeys', url: 'preview', durationMs: 30000, highlightMs: 8000, lengthMs: 15000 } },
      ],
    };
  }
  if (cmd === 'userStories') return { ok: true, items: [] };
  if (cmd === 'findStory') {
    return arguments[1]?.storyId === '404'
      ? { ok: false, error: "Couldn't get the original story file. Tap the story to open it, then press Add to your story there.", tried: ['page data: 0 items'] }
      : { ok: true, item: { id: '3555', userId: '77', username: arguments[1]?.username || 'someone', pic: '', takenAt: Date.now() / 1000 - 7200, expired: false, isVideo: false, imageUrl: 'icons/icon-128.png', videoUrl: '' } };
  }
  if (cmd === 'userInfo') {
    const c = document.createElement('canvas'); c.width = c.height = 80;
    const x = c.getContext('2d'); x.fillStyle = '#4f5bd5'; x.fillRect(0, 0, 80, 80);
    return { ok: true, userId: '1002', pic: c.toDataURL() };
  }
  return { ok: true, mediaId: 'preview', preview: true };
}

// ---------------------------------------------------------------- log

const logEl = $('log');
function log(level, text, data) {
  const line = document.createElement('div');
  line.className = level;
  if (level === 'mode') { // section divider
    const s = document.createElement('span'); s.textContent = text; line.appendChild(s);
    logEl.appendChild(line); logEl.scrollTop = logEl.scrollHeight;
    return;
  }
  const t = new Date().toLocaleTimeString();
  line.textContent = `[${t}] ${text}${data ? '\n    ' + (typeof data === 'string' ? data : JSON.stringify(data)) : ''}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}
if (IS_EXT) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'log') log(msg.level, '[instagram] ' + msg.text, msg.data);
  });
} else {
  log('info', 'Preview mode: not running as an extension, Instagram calls are mocked.');
}
$('log-clear').onclick = () => (logEl.textContent = '');
$('diagnose').onclick = async () => {
  log('info', 'Running diagnostics against instagram.com…');
  const r = await call('diagnose');
  if (!r?.ok) return log('error', `Diagnostics failed: ${r?.error}`);
  log('ok', 'Diagnostics report (copy the log and share it):', r.report);
};
$('log-copy').onclick = async () => {
  await navigator.clipboard.writeText(logEl.innerText);
  log('ok', 'Log copied to clipboard.');
};

// ---------------------------------------------------------------- drawing

const COLORS = { mention: '#8a3ab9', hashtag: '#e1306c', location: '#5851db', text: '#111111', music: '#111111', link: '#0b6bcb' };

// Two background colours (top and bottom) taken from the story itself, like
// Instagram's reshare backdrop.
function repostColors(img) {
  if (img.__colors) return img.__colors;
  const c = document.createElement('canvas');
  c.width = 1; c.height = 2;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, 1, 2);
  const d = x.getImageData(0, 0, 1, 2).data;
  const tone = (i) => `rgb(${[0, 1, 2].map((k) => Math.round(d[i + k] * 0.7 + 45)).join(',')})`;
  return (img.__colors = [tone(0), tone(4)]);
}

// A reshared story: the original as a rounded card on its own colours, with
// the owner's picture and name in its top-left corner (tappable on Instagram).
function drawRepost(c, w, h, img) {
  const rp = state.repost;
  const [top, bottom] = repostColors(img);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  const iw = img.naturalWidth, ih = img.naturalHeight;
  const s = Math.min(w / iw, h / ih) * state.zoom;
  const dw = iw * s, dh = ih * s;
  const x = (w - dw) / 2 + state.offX * w, y = (h - dh) / 2 + state.offY * h;
  const r = dw * 0.04;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = w * 0.03; c.shadowOffsetY = w * 0.008;
  c.fillStyle = '#000';
  c.beginPath(); c.roundRect(x, y, dw, dh, r); c.fill();
  c.restore();
  c.save();
  c.beginPath(); c.roundRect(x, y, dw, dh, r); c.clip();
  c.drawImage(img, x, y, dw, dh);
  const scrim = c.createLinearGradient(0, y, 0, y + dw * 0.18);
  scrim.addColorStop(0, 'rgba(0,0,0,.4)'); scrim.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = scrim; c.fillRect(x, y, dw, dw * 0.18);
  c.restore();

  // owner: avatar + username
  const pad = dw * 0.035, av = dw * 0.075, gap = dw * 0.025, fs = dw * 0.04;
  const ax = x + pad, ay = y + pad, mid = ay + av / 2;
  c.save();
  c.beginPath(); c.arc(ax + av / 2, mid, av / 2, 0, Math.PI * 2); c.closePath();
  c.fillStyle = '#8e8e8e'; c.fill();
  if (rp.avatar) {
    c.save(); c.clip(); c.drawImage(rp.avatar, ax, ay, av, av); c.restore();
  } else {
    c.fillStyle = '#fff'; c.font = `600 ${av * 0.5}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText((rp.username[0] || '?').toUpperCase(), ax + av / 2, mid);
  }
  c.lineWidth = Math.max(1, av * 0.05); c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
  c.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = fs * 0.3;
  c.fillStyle = '#fff';
  c.fillText(rp.username, ax + av + gap, mid);
  const tw = c.measureText(rp.username).width;
  c.restore();
  const bw = av + gap + tw + pad * 0.5;
  rp.box = { cx: (ax + bw / 2) / w, cy: mid / h, w: bw / w, h: (av + pad * 0.5) / h };
}

function drawBackground(c, w, h) {
  if (state.repost && state.img) return drawRepost(c, w, h, state.img);
  c.fillStyle = state.bgColor;
  c.fillRect(0, 0, w, h);
  const img = state.img;
  if (!img) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const cover = Math.max(w / iw, h / ih);
  const contain = Math.min(w / iw, h / ih);
  if (state.fit === 'contain') {
    c.save();
    c.filter = `blur(${Math.round(w * 0.04)}px) brightness(0.7)`;
    const s = cover * 1.15;
    c.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
    c.restore();
  }
  const s = (state.fit === 'cover' ? cover : contain) * state.zoom;
  const dw = iw * s, dh = ih * s;
  c.drawImage(img, (w - dw) / 2 + state.offX * w, (h - dh) / 2 + state.offY * h, dw, dh);
}

function drawSticker(c, w, h, s, selected) {
  const u = w / W;
  const cx = s.x * w, cy = s.y * h;
  c.save();
  c.translate(cx, cy);
  c.rotate(((s.rot || 0) * Math.PI) / 180);
  let bw, bh;

  if (s.type === 'image') {
    const im = s.data.img;
    bw = w * 0.45 * s.scale; bh = (bw * im.naturalHeight) / im.naturalWidth;
    c.drawImage(im, -bw / 2, -bh / 2, bw, bh);
  } else if (s.type === 'emoji') {
    const fs = Math.round(170 * s.scale * u);
    c.font = `${fs}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif`;
    c.textBaseline = 'middle'; c.textAlign = 'center';
    c.fillText(s.label, 0, fs * 0.04);
    bw = bh = fs * 1.2;
  } else if (s.type === 'poll' || s.type === 'question' || s.type === 'slider') {
    [bw, bh] = drawInteractive(c, w, s, u);
  } else {
    const fs = Math.round(56 * s.scale * u);
    c.font = `700 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    const tw = c.measureText(s.label).width;
    const padX = fs * 0.55, padY = fs * 0.4;
    bw = tw + padX * 2; bh = fs + padY * 2;
    const x = -bw / 2, y = -bh / 2;

    if (s.style !== 'plain') {
      c.save();
      c.shadowColor = 'rgba(0,0,0,.25)';
      c.shadowBlur = fs * 0.3;
      if (s.style === 'gradient') {
        const g = c.createLinearGradient(x, y, x + bw, y + bh);
        g.addColorStop(0, '#833ab4'); g.addColorStop(0.5, '#e1306c'); g.addColorStop(1, '#f77737');
        c.fillStyle = g;
      } else {
        c.fillStyle = s.style === 'dark' ? 'rgba(20,20,24,.92)' : '#ffffff';
      }
      c.beginPath();
      c.roundRect(x, y, bw, bh, fs * 0.35);
      c.fill();
      c.restore();
    }

    if (s.style === 'plain') {
      c.save();
      c.shadowColor = 'rgba(0,0,0,.6)';
      c.shadowBlur = fs * 0.25;
      c.fillStyle = '#fff';
      c.fillText(s.label, 0, 0);
      c.restore();
    } else {
      c.fillStyle = s.style === 'light' ? COLORS[s.type] : '#ffffff';
      c.fillText(s.label, 0, 0);
    }
  }

  s.box = { cx: s.x, cy: s.y, w: bw / w, h: bh / h, rot: s.rot || 0 };

  if (selected) {
    c.strokeStyle = '#4da3ff';
    c.lineWidth = Math.max(2, w / 270);
    c.setLineDash([w / 90, w / 140]);
    c.strokeRect(-bw / 2 - 6, -bh / 2 - 6, bw + 12, bh + 12);
  }
  c.restore();
}

// Instagram-style poll / question / slider cards, drawn centred on the origin.
// Always baked into the image, so they show even if Instagram doesn't make them tappable.
function drawInteractive(c, w, s, u) {
  const d = s.data;
  const bw = w * 0.78 * s.scale;
  const fs = 40 * u * s.scale;
  const font = (wt, px) => `${wt} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const wrap = (text, maxW, px) => {
    c.font = font(700, px);
    const words = String(text).split(/\s+/); const lines = []; let line = '';
    for (const wd of words) {
      const t = line ? line + ' ' + wd : wd;
      if (c.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t;
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  };
  const pad = fs * 0.7;
  const lines = wrap(d.question || (s.type === 'question' ? 'Ask me a question' : 'Question'), bw - pad * 2, fs);
  const textH = lines.length * fs * 1.25;
  let bh;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = fs * 0.4;
  if (s.type === 'question') {
    bh = pad * 2 + textH + fs * 2.6;
    const g = c.createLinearGradient(-bw / 2, -bh / 2, bw / 2, bh / 2);
    g.addColorStop(0, '#833ab4'); g.addColorStop(1, '#e1306c');
    c.fillStyle = g; c.beginPath(); c.roundRect(-bw / 2, -bh / 2, bw, bh, fs * 0.6); c.fill();
  } else {
    bh = pad * 2 + textH + (s.type === 'poll' ? fs * 2.2 : fs * 1.9);
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-bw / 2, -bh / 2, bw, bh, fs * 0.6); c.fill();
  }
  c.restore();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = s.type === 'question' ? '#fff' : '#111';
  c.font = font(700, fs);
  lines.forEach((ln, i) => c.fillText(ln, 0, -bh / 2 + pad + fs * 0.62 + i * fs * 1.25));
  const y0 = -bh / 2 + pad + textH;
  if (s.type === 'poll') {
    const oh = fs * 1.7, ow = (bw - pad * 2 - fs * 0.3) / 2;
    [d.a || 'Yes', d.b || 'No'].forEach((txt, i) => {
      const x = -bw / 2 + pad + i * (ow + fs * 0.3);
      c.fillStyle = '#f0f0f3'; c.beginPath(); c.roundRect(x, y0 + fs * 0.2, ow, oh, fs * 0.4); c.fill();
      c.fillStyle = '#111'; c.font = font(700, fs * 0.8);
      c.fillText(String(txt).slice(0, 20), x + ow / 2, y0 + fs * 0.2 + oh / 2);
    });
  } else if (s.type === 'question') {
    const ih = fs * 1.6;
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-bw / 2 + pad, y0 + fs * 0.4, bw - pad * 2, ih, fs * 0.4); c.fill();
    c.fillStyle = '#8a8a93'; c.font = font(500, fs * 0.75);
    c.fillText('Type something…', 0, y0 + fs * 0.4 + ih / 2);
  } else {
    const ty = y0 + fs * 0.95, tx0 = -bw / 2 + pad, tx1 = bw / 2 - pad;
    c.fillStyle = '#d9d9de'; c.beginPath(); c.roundRect(tx0, ty - fs * 0.12, tx1 - tx0, fs * 0.24, fs * 0.12); c.fill();
    const hx = tx0 + (tx1 - tx0) * 0.5;
    c.font = font(400, fs * 1.4); c.fillStyle = '#111';
    c.fillText(d.emoji || '😍', hx, ty);
  }
  return [bw, bh];
}

function drawStrokes(c, w, h) {
  for (const st of state.strokes) {
    if (!st.pts.length) continue;
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = st.color;
    c.globalAlpha = st.hl ? 0.4 : 1;
    c.lineWidth = st.w * w;
    c.beginPath();
    st.pts.forEach((p, i) => (i ? c.lineTo(p.x * w, p.y * h) : c.moveTo(p.x * w, p.y * h)));
    if (st.pts.length === 1) c.lineTo(st.pts[0].x * w + 0.01, st.pts[0].y * h);
    c.stroke();
    c.restore();
  }
}

function render(c, w, h, ui = false) {
  drawBackground(c, w, h);
  state.stickers.forEach((s, i) => {
    if (s.type === 'usertag') { if (ui) drawUsertag(c, w, h, s, i === state.selected); } // tags are metadata, never exported
    else drawSticker(c, w, h, s, ui && i === state.selected);
  });
  drawStrokes(c, w, h);
  if (ui && state.overlay && state.mode === 'story' && (state.img || state.stickers.length)) drawOverlay(c, w, h);
}

// Post people-tag: Instagram's dark bubble pointing at the tagged spot.
function drawUsertag(c, w, h, s, selected) {
  const u = w / 1080, fs = 34 * u * s.scale;
  c.save();
  c.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const text = s.data.username;
  const bw = c.measureText(text).width + fs * 1.2, bh = fs * 1.9, ah = fs * 0.45;
  const cx = s.x * w, cy = s.y * h, x = cx - bw / 2, y = cy + ah;
  c.fillStyle = 'rgba(20,20,20,.86)';
  c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + ah, y); c.lineTo(cx - ah, y); c.closePath(); c.fill();
  c.beginPath(); c.roundRect(x, y, bw, bh, fs * 0.3); c.fill();
  c.fillStyle = '#fff'; c.fillText(text, cx, y + bh / 2);
  if (selected) {
    c.strokeStyle = '#4da3ff'; c.lineWidth = Math.max(2, w / 270); c.setLineDash([w / 90, w / 140]);
    c.strokeRect(x - 6, cy - 6, bw + 12, bh + ah + 12);
  }
  c.restore();
  s.box = { cx: s.x, cy: (cy + ah + bh / 2) / h, w: bw / w, h: (bh + ah * 2) / h };
}

// Instagram story chrome, preview only (never exported): progress bar,
// profile row and reply bar, so the preview feels like the real thing.
function drawOverlay(c, w, h) {
  const u = w / 1080;
  c.save();
  const top = c.createLinearGradient(0, 0, 0, 340 * u);
  top.addColorStop(0, 'rgba(0,0,0,.35)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = top; c.fillRect(0, 0, w, 340 * u);
  // progress bar (below the phone's status-bar / camera area)
  const py = 96 * u;
  c.fillStyle = 'rgba(255,255,255,.45)';
  c.beginPath(); c.roundRect(24 * u, py, w - 48 * u, 6 * u, 3 * u); c.fill();
  c.fillStyle = '#fff';
  c.beginPath(); c.roundRect(24 * u, py, (w - 48 * u) * 0.35, 6 * u, 3 * u); c.fill();
  // avatar + name
  const ax = 70 * u, ay = 180 * u, ar = 40 * u;
  const ring = c.createLinearGradient(ax - ar, ay + ar, ax + ar, ay - ar);
  ring.addColorStop(0, '#feda75'); ring.addColorStop(0.5, '#d62976'); ring.addColorStop(1, '#4f5bd5');
  c.fillStyle = ring; c.beginPath(); c.arc(ax, ay, ar, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#c9b6cf'; c.beginPath(); c.arc(ax, ay, ar - 6 * u, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff';
  c.font = `600 ${34 * u}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  c.fillText('Your story', 128 * u, ay);
  const nameW = c.measureText('Your story').width;
  c.fillStyle = 'rgba(255,255,255,.75)'; c.font = `400 ${32 * u}px system-ui, sans-serif`;
  c.fillText('now', 128 * u + nameW + 18 * u, ay);
  c.fillStyle = '#fff'; c.font = `700 ${44 * u}px system-ui, sans-serif`; c.textAlign = 'right';
  c.fillText('⋯   ✕', w - 40 * u, ay);
  // reply bar
  const bot = c.createLinearGradient(0, h - 240 * u, 0, h);
  bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,.35)');
  c.fillStyle = bot; c.fillRect(0, h - 240 * u, w, 240 * u);
  const by = h - 150 * u, bh = 96 * u;
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3 * u;
  c.beginPath(); c.roundRect(36 * u, by, w - 260 * u, bh, bh / 2); c.stroke();
  c.fillStyle = '#fff'; c.font = `400 ${34 * u}px system-ui, sans-serif`; c.textAlign = 'left';
  c.fillText('Send message', 76 * u, by + bh / 2);
  c.font = `400 ${52 * u}px system-ui, sans-serif`; c.textAlign = 'center';
  c.fillText('♡', w - 170 * u, by + bh / 2);
  c.fillText('➤', w - 80 * u, by + bh / 2);
  c.restore();
}

// M3 slider active-track fill
function syncRange(el) {
  const min = +el.min || 0, max = +el.max || 1;
  const pct = max > min ? ((el.value - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--p', `${pct}%`);
  el.style.setProperty('--stop', pct >= 98 ? 'transparent' : 'var(--primary)'); // M3 stop dot hides under the handle
  const out = document.querySelector(`.val[data-for="${el.id}"]`);
  if (out) out.textContent = el.dataset.fmt === '%' ? `${Math.round(el.value * 100)}%` : el.dataset.fmt === 'deg' ? `${Math.round(el.value)}°` : `${(+el.value).toFixed(1)}×`;
}

// File pickers are real buttons (keyboard reachable) that open hidden inputs.
document.querySelectorAll('[data-file]').forEach((b) => (b.onclick = () => $(b.dataset.file).click()));
const syncAllRanges = () => document.querySelectorAll('input[type=range]').forEach(syncRange);
document.addEventListener('input', (e) => { if (e.target.type === 'range') syncRange(e.target); });

function redraw() {
  render(ctx, W, H, true);
  $('drop-hint').hidden = !!state.img;
  updateSelCard();
  syncAllRanges();
}

// ---------------------------------------------------------------- background

function loadImage(file) {
  if (!file || !file.type.startsWith('image/')) return log('error', 'That file is not an image.');
  const img = new Image();
  img.onload = () => {
    state.img = img;
    state.repost = null;
    state.offX = state.offY = 0;
    log('info', `Loaded image ${file.name} (${img.naturalWidth}×${img.naturalHeight})`);
    redraw();
  };
  img.onerror = () => log('error', 'Could not read that image.');
  img.src = URL.createObjectURL(file);
}
$('file').onchange = (e) => {
  const files = [...e.target.files];
  if (state.mode === 'post') addSlidesFromFiles(files, !addingSlide);
  else loadImage(files[0]);
  addingSlide = false;
  e.target.value = '';
};
$('fit').onchange = (e) => { state.fit = e.target.value; redraw(); };
$('zoom').oninput = (e) => { state.zoom = +e.target.value; redraw(); };
$('bgcolor').oninput = (e) => { state.bgColor = e.target.value; $('bgcolor-hex').textContent = e.target.value; redraw(); };

const drop = $('drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const files = [...e.dataTransfer.files];
  if (state.mode === 'post') addSlidesFromFiles(files, true);
  else loadImage(files[0]);
});

// ---------------------------------------------------------------- dragging

let drag = null;
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}
function hitTest(p) {
  for (let i = state.stickers.length - 1; i >= 0; i--) {
    const b = state.stickers[i].box;
    if (!b) continue;
    // Move the pointer into the sticker's own (unrotated) frame, in canvas pixels.
    const r = (-(b.rot || 0) * Math.PI) / 180;
    const dx = (p.x - b.cx) * W, dy = (p.y - b.cy) * H;
    const lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r);
    if (Math.abs(lx) <= (b.w * W) / 2 && Math.abs(ly) <= (b.h * H) / 2) return i;
  }
  return -1;
}
canvas.addEventListener('pointerdown', (e) => {
  const p = pointerPos(e);
  if (state.drawing) {
    const hl = $('draw-tool').value === 'hl';
    const st = { color: $('draw-color').value, hl, w: (hl ? 0.045 : 0.012) * +$('draw-size').value, pts: [p] };
    state.strokes.push(st);
    drag = { kind: 'draw', st };
    canvas.setPointerCapture(e.pointerId);
    redraw();
    return;
  }
  const i = hitTest(p);
  state.selected = i;
  if (i >= 0) {
    const s = state.stickers[i];
    drag = { kind: 'sticker', s, dx: s.x - p.x, dy: s.y - p.y };
  } else if (state.img) {
    drag = { kind: 'pan', sx: p.x - state.offX, sy: p.y - state.offY };
  }
  canvas.setPointerCapture(e.pointerId);
  redraw();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = pointerPos(e);
  if (drag.kind === 'draw') { drag.st.pts.push(p); redraw(); return; }
  if (drag.kind === 'sticker') {
    drag.s.x = Math.min(0.98, Math.max(0.02, p.x + drag.dx));
    drag.s.y = Math.min(0.98, Math.max(0.02, p.y + drag.dy));
  } else {
    state.offX = p.x - drag.sx;
    state.offY = p.y - drag.sy;
  }
  redraw();
});
canvas.addEventListener('pointerup', () => (drag = null));
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected >= 0 && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    deleteSelected();
  }
});

// ---------------------------------------------------------------- stickers

const PLACEHOLDER = { mention: 'Username', hashtag: 'Hashtag', location: 'Search places', text: 'Sticker text' };
const PLACEHOLDER_POST = { mention: 'Username to tag', hashtag: 'Hashtag for the caption', location: 'Post location', text: 'Text on the image' };

function addSticker(type, label, data = {}) {
  const s = { type, label, data, x: 0.5, y: 0.3 + (state.stickers.length % 6) * 0.08, scale: 1, rot: 0, style: type === 'text' ? 'plain' : 'light', box: null };
  state.stickers.push(s);
  state.selected = state.stickers.length - 1;
  log('info', `Added ${type} sticker: ${label}`);
  redraw();
  return s;
}
function deleteSelected() {
  const s = state.stickers[state.selected];
  if (!s) return;
  state.stickers.splice(state.selected, 1);
  if (s.type === 'music') $('a-label').checked = false;
  state.selected = -1;
  redraw();
}

function updateSelCard() {
  const s = state.stickers[state.selected];
  $('sel-card').hidden = !s;
  if (!s) return;
  const what = { usertag: 'People tag', mention: 'Mention · tappable', hashtag: 'Hashtag · tappable', location: 'Location · tappable', text: 'Text', music: 'Song label', emoji: 'Emoji', image: 'Photo sticker', poll: 'Poll', question: 'Question box', slider: 'Emoji slider', link: 'Link · tappable' }[s.type];
  const nm = $('sel-name');
  nm.textContent = '';
  const t1 = document.createElement('strong'); t1.textContent = s.type === 'usertag' ? '@' + s.label : s.label;
  const t2 = document.createElement('span'); t2.textContent = what;
  nm.append(t1, t2);
  $('sel-size').value = s.scale;
  $('sel-style').value = s.style;
  const plainTypes = ['usertag', 'emoji', 'image', 'poll', 'question', 'slider'];
  $('sel-style-row').hidden = plainTypes.includes(s.type); // these have fixed looks
  $('sel-rot-row').hidden = s.type === 'usertag';
  $('sel-rot').value = s.rot || 0;
  $('sel-front').hidden = s.type === 'usertag';
  $('sel-open').hidden = s.type !== 'link';
}
$('sel-size').oninput = (e) => { const s = state.stickers[state.selected]; if (s) { s.scale = +e.target.value; redraw(); } };
$('sel-rot').oninput = (e) => { const s = state.stickers[state.selected]; if (s) { s.rot = +e.target.value; redraw(); } };
$('sel-style').onchange = (e) => { const s = state.stickers[state.selected]; if (s) { s.style = e.target.value; redraw(); } };
$('sel-del').onclick = deleteSelected;
$('sel-front').onclick = () => {
  const s = state.stickers.splice(state.selected, 1)[0];
  if (!s) return;
  state.stickers.push(s);
  state.selected = state.stickers.length - 1;
  redraw();
};

// tabs + search
const q = $('q');
const results = $('results');
document.querySelectorAll('#tabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-checked', String(x === b));
    });
    $('q-icon').setAttribute('href', { mention: '#i-at', hashtag: '#i-tag', location: '#i-pin', text: '#i-text' }[b.dataset.t]);
    state.tab = b.dataset.t;
    q.placeholder = (state.mode === 'post' ? PLACEHOLDER_POST : PLACEHOLDER)[state.tab];
    $('add-free').hidden = state.tab === 'location'; // places are picked from the list
    results.innerHTML = '';
    if (q.value && state.tab === 'location') runSearch();
    q.focus();
  };
});

async function addFree() {
  const v = q.value.trim();
  if (!v) return;
  if (state.tab === 'mention') {
    // Exact-username lookup (Instagram blocks live user search on the web).
    $('add-free').disabled = true;
    const r = await call('search', { query: v, kind: 'user' });
    $('add-free').disabled = false;
    if (!r?.ok || !r.users.length) return log('error', r?.error || `No account "${v}"`);
    const u = r.users[0];
    if (state.mode === 'post') { const t = addSticker('usertag', u.username, u); t.y = 0.5; redraw(); }
    else addSticker('mention', '@' + u.username.toUpperCase(), u);
  } else if (state.tab === 'text') addSticker('text', v);
  else if (state.tab === 'hashtag') {
    const name = v.replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!name) return;
    if (state.mode === 'post') addCaptionHashtag(name);
    else addSticker('hashtag', '#' + name.toUpperCase(), { name });
  }
  q.value = '';
  results.innerHTML = '';
}
$('add-free').onclick = addFree;
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    if (state.tab === 'location') results.querySelector('li')?.click();
    else addFree();
  }
});

let searchTimer, searchSeq = 0;
q.addEventListener('input', () => {
  clearTimeout(searchTimer);
  if (state.tab !== 'location') return; // only places have live search
  searchTimer = setTimeout(runSearch, 300);
});

async function runSearch() {
  const query = q.value.trim().replace(/^[@#]/, '');
  if (!query || state.tab === 'text') { results.innerHTML = ''; return; }
  const seq = ++searchSeq;
  const r = await call('search', { query, kind: state.tab === 'mention' ? 'user' : state.tab });
  if (seq !== searchSeq) return; // stale
  results.innerHTML = '';
  if (!r?.ok) { log('error', `Search failed: ${r?.error}`); return; }

  const items =
    state.tab === 'mention' ? r.users.map((u) => ({
      pic: u.pic, title: u.username + (u.verified ? ' ✔' : ''), sub: u.full_name,
      add: () => addSticker('mention', '@' + u.username.toUpperCase(), u),
    })) :
    state.tab === 'hashtag' ? r.hashtags.map((h) => ({
      title: '#' + h.name, sub: h.count ? `${h.count.toLocaleString()} posts` : '',
      add: () => addSticker('hashtag', '#' + h.name.toUpperCase(), h),
    })) :
    r.places.map((p) => ({
      title: '📍 ' + p.name, sub: p.subtitle,
      add: () => (state.mode === 'post' ? setPostLocation(p) : addSticker('location', '📍 ' + p.name.toUpperCase(), p)),
    }));

  if (!items.length) results.innerHTML = '<li class="sub">No results</li>';
  for (const it of items) {
    const li = document.createElement('li');
    if (it.pic !== undefined) {
      const img = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      if (it.pic) img.src = it.pic;
      img.onerror = () => (img.style.visibility = 'hidden');
      li.appendChild(img);
    }
    const txt = document.createElement('div');
    txt.innerHTML = '<div></div><div class="sub"></div>';
    txt.children[0].textContent = it.title;
    txt.children[1].textContent = it.sub || '';
    li.appendChild(txt);
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.onclick = () => { it.add(); q.value = ''; results.innerHTML = ''; };
    results.appendChild(li);
  }
}

// ---------------------------------------------------------------- music

// state.music = { kind: 'ig'|'file', title, artist, blobUrl, track? }
const audioPreview = $('audio-preview');
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function musicSticker() { return state.stickers.find((s) => s.type === 'music'); }
function musicLabelText() {
  const m = state.music;
  return '♫ ' + ($('a-title').value.trim() || (m ? m.title : '') || 'Music');
}

// source tabs
document.querySelectorAll('#mtabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#mtabs button').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-checked', String(x === b));
    });
    $('m-ig').hidden = b.dataset.m !== 'ig';
    $('m-file').hidden = b.dataset.m !== 'file';
    $('audio-panel').hidden = b.dataset.m !== 'file';
    // The library isn't available on the web: drop audio-file music so the preview matches what posts.
    if (b.dataset.m === 'ig' && state.music) { $('a-clear').click(); log('info', 'Audio-file music removed.'); }
    $('mresults').innerHTML = '';
  };
});

// Set the chosen music (either Instagram track or local file) and show controls.
function setMusic(m, defaultStartSec = 0) {
  if (state.music?.blobUrl) URL.revokeObjectURL(state.music.blobUrl);
  state.music = m;
  audioPreview.src = m.blobUrl;
  $('a-title').value = m.artist ? `${m.title} · ${m.artist}` : m.title;
  $('audio-controls').hidden = false;
  $('a-sticker-row').hidden = m.kind !== 'ig';
  audioPreview.onloadedmetadata = () => {
    const d = audioPreview.duration;
    $('a-start').max = Math.max(0, d - 1);
    $('a-start').value = Math.min(defaultStartSec, Math.max(0, d - +$('a-len').value));
    updateStartLabel();
    $('audio-info').textContent = `${m.kind === 'ig' ? 'Instagram music' : 'Your file'}: ${m.title}${m.artist ? ' – ' + m.artist : ''} (${fmtTime(d)}). Story will post as a video.`;
  };
  const s = musicSticker();
  if (s) { s.label = musicLabelText(); redraw(); }
  else if ($('a-label').checked) {
    const n = addSticker('music', musicLabelText());
    n.y = 0.17; n.style = 'dark'; redraw();
  }
  log('info', `Music selected: ${m.title}${m.artist ? ' – ' + m.artist : ''}`);
}

function updateStartLabel() {
  const el = $('a-start');
  const st = +el.value;
  const total = audioPreview.duration || (+el.max + 1) || 1;
  const end = Math.min(total, st + +$('a-len').value);
  $('a-start-v').textContent = `${fmtTime(st)} → ${fmtTime(end)}`;
  // Show the selected clip window on the slider track.
  const max = +el.max || 1;
  el.style.setProperty('--p', `${(st / max) * 100}%`);
  el.style.setProperty('--p2', `${Math.min(100, (end / max) * 100)}%`);
  $('clip-range').style.setProperty('--endf', String(Math.min(1, end / max)));
}
$('a-start').oninput = () => { updateStartLabel(); audioPreview.currentTime = +$('a-start').value; };
$('a-len').onchange = updateStartLabel;

// Preview exactly the clip that will be used.
let clipStop = null;
function setPlayLabel(playing) {
  $('a-play').querySelector('use').setAttribute('href', playing ? '#i-stop' : '#i-play');
  $('a-play-lbl').textContent = playing ? 'Stop' : 'Preview';
}
$('a-play').onclick = () => {
  clearTimeout(clipStop);
  if (!audioPreview.paused) { audioPreview.pause(); return; }
  const { start, len } = musicWindow();
  audioPreview.currentTime = start;
  audioPreview.play();
  clipStop = setTimeout(() => audioPreview.pause(), len * 1000);
};
audioPreview.addEventListener('play', () => setPlayLabel(true));
audioPreview.addEventListener('pause', () => setPlayLabel(false));

// local file
$('audio').onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  setMusic({ kind: 'file', title: f.name.replace(/\.[^.]+$/, ''), artist: '', blobUrl: URL.createObjectURL(f) });
};

// Instagram music search
let mTimer, mSeq = 0;
$('mq').addEventListener('input', () => {
  clearTimeout(mTimer);
  mTimer = setTimeout(runMusicSearch, 400);
});
$('mq').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(mTimer); runMusicSearch(); } });

async function runMusicSearch() {
  const query = $('mq').value.trim();
  const list = $('mresults');
  if (!query) { list.innerHTML = ''; return; }
  const seq = ++mSeq;
  list.innerHTML = '<li class="sub">Searching Instagram music…</li>';
  const r = await call('musicSearch', { query, browseSessionId: state.browseSession });
  if (seq !== mSeq) return;
  list.innerHTML = '';
  if (!r?.ok) {
    list.innerHTML = '<li class="sub">Instagram music not available – see log</li>';
    log('error', r?.error || 'Music search failed');
    return;
  }
  for (const t of r.tracks.slice(0, 25)) {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    if (t.cover) img.src = t.cover;
    img.onerror = () => (img.style.visibility = 'hidden');
    const txt = document.createElement('div');
    txt.innerHTML = '<div></div><div class="sub"></div>';
    txt.children[0].textContent = (t.explicit ? '🅴 ' : '') + t.title;
    txt.children[1].textContent = [t.artist, t.durationMs ? fmtTime(t.durationMs / 1000) : ''].filter(Boolean).join(' · ');
    li.append(img, txt);
    li.onclick = () => pickTrack(t);
    list.appendChild(li);
  }
  if (!r.tracks.length) list.innerHTML = '<li class="sub">No songs found</li>';
}

async function pickTrack(t) {
  $('mresults').innerHTML = '<li class="sub">Loading track…</li>';
  try {
    let blob;
    if (IS_EXT) {
      const res = await fetch(t.url);
      if (!res.ok) throw new Error(`audio download HTTP ${res.status}`);
      blob = await res.blob();
    } else {
      blob = toneWav(30); // preview mode stand-in
    }
    $('mresults').innerHTML = '';
    $('mq').value = '';
    $('a-len').value = '15';
    setMusic({ kind: 'ig', title: t.title, artist: t.artist, blobUrl: URL.createObjectURL(blob), track: t }, t.highlightMs / 1000);
  } catch (e) {
    $('mresults').innerHTML = '';
    log('error', `Could not load track: ${e.message || e}`);
  }
}

// Synthetic audio for preview mode only.
function toneWav(sec) {
  const sr = 22050, n = sr * sec, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((i / sr) * 2 * Math.PI * 440) * 6000, true);
  return new Blob([b], { type: 'audio/wav' });
}

$('a-label').onchange = (e) => {
  const s = musicSticker();
  if (e.target.checked && !s && state.music) {
    const n = addSticker('music', musicLabelText());
    n.y = 0.17; n.style = 'dark'; redraw();
  } else if (!e.target.checked && s) {
    state.stickers.splice(state.stickers.indexOf(s), 1);
    state.selected = -1;
    redraw();
  }
};
$('a-title').oninput = () => { const s = musicSticker(); if (s) { s.label = musicLabelText(); redraw(); } };
$('a-clear').onclick = () => {
  if (state.music?.blobUrl) URL.revokeObjectURL(state.music.blobUrl);
  state.music = null;
  audioPreview.removeAttribute('src');
  $('audio').value = '';
  $('audio-controls').hidden = true;
  $('audio-info').textContent = 'No music – story will post as a photo.';
  const s = musicSticker();
  if (s) state.stickers.splice(state.stickers.indexOf(s), 1);
  state.selected = -1;
  redraw();
};

function musicWindow() {
  const start = Math.max(0, +$('a-start').value || 0);
  const total = audioPreview.duration || 60;
  const len = Math.min(+$('a-len').value || 15, Math.max(1, total - start));
  return { start, len, volume: +$('a-vol').value };
}

// ---------------------------------------------------------------- export

function exportPhoto(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  render(c.getContext('2d'), w, h, false);
  return c.toDataURL('image/jpeg', 0.92);
}

const MP4_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4;codecs=avc1', 'video/mp4'];

async function renderVideo(onProgress) {
  const mime = MP4_TYPES.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('This browser cannot record MP4 video, which is required for music stories. Try a current version of Chrome or Edge.');
  const { start, len, volume } = musicWindow();
  log('info', `Rendering ${len.toFixed(1)} s video (${mime}), audio from ${start}s…`);

  const c = document.createElement('canvas');
  c.width = VW; c.height = VH;
  const cc = c.getContext('2d');
  render(cc, VW, VH, false);

  const el = new Audio(state.music.blobUrl);
  await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(new Error('Could not decode the audio file')); });
  if (start > 0) {
    const seeked = new Promise((res) => (el.onseeked = res));
    el.currentTime = start;
    await seeked;
  }

  const ac = new AudioContext();
  const src = ac.createMediaElementSource(el);
  const gain = ac.createGain();
  gain.gain.value = volume;
  const dest = ac.createMediaStreamDestination();
  src.connect(gain).connect(dest);

  // captureStream(0) + requestFrame() pushes frames explicitly, so recording
  // works even if the page isn't being composited (e.g. window in background).
  const vtrack = c.captureStream(0).getVideoTracks()[0];
  const stream = new MediaStream([vtrack, ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((res) => (rec.onstop = res));

  rec.start(250);
  await el.play();
  const t0 = performance.now();
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      render(cc, VW, VH, false);
      vtrack.requestFrame();
      onProgress?.(Math.min(1, t / len));
      if (t >= len) { clearInterval(timer); resolve(); }
    }, 1000 / 30);
  });
  rec.stop();
  el.pause();
  await stopped;
  await ac.close();

  const blob = new Blob(chunks, { type: 'video/mp4' });
  log('info', `Rendered video: ${(blob.size / 1024 / 1024).toFixed(2)} MB`);
  return { blob, durationMs: Math.round(len * 1000), cover: c.toDataURL('image/jpeg', 0.9) };
}

const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

function round(n) { return Math.round(n * 10000) / 10000; }

function buildFields(skipInteractive = false) {
  const mentions = [], hashtags = [], locations = [], polls = [], sliders = [], questions = [], links = [], ids = new Set();
  const rid = () => String(Date.now()) + Math.floor(Math.random() * 1e6);
  for (const s of state.stickers) {
    const b = s.box;
    if (!b) continue;
    const base = { x: round(b.cx), y: round(b.cy), z: 0, width: round(b.w), height: round(b.h), rotation: s.rot || 0 };
    if (s.type === 'mention') {
      mentions.push({ ...base, type: 'mention', user_id: String(s.data.pk), is_sticker: false, display_type: 'mention_username' });
      ids.add('mention_sticker');
    } else if (s.type === 'hashtag') {
      hashtags.push({ ...base, type: 'hashtag', tag_name: s.data.name, is_sticker: false });
      ids.add('hashtag_sticker');
    } else if (s.type === 'location') {
      locations.push({ ...base, type: 'location', location_id: String(s.data.pk), is_sticker: true });
      ids.add('location_sticker');
    } else if (!skipInteractive && s.type === 'link') {
      links.push({ ...base, type: 'story_link', is_sticker: true, link_type: 'web', url: s.data.url });
      ids.add('link_sticker_default');
    } else if (!skipInteractive && s.type === 'poll') {
      polls.push({ ...base, is_sticker: true, poll_sticker: { poll_id: rid(), question: s.data.question || '', tallies: [{ text: s.data.a || 'Yes', count: 0, font_size: 28 }, { text: s.data.b || 'No', count: 0, font_size: 28 }], viewer_vote: 0, viewer_can_vote: true, finished: false } });
      ids.add('polling_sticker_vibrant');
    } else if (!skipInteractive && s.type === 'slider') {
      sliders.push({ ...base, is_sticker: true, slider_sticker: { slider_id: rid(), question: s.data.question || '', emoji: s.data.emoji || '😍', background_color: '#ffffff', text_color: '#000000', viewer_can_vote: true, slider_vote_count: 0, slider_vote_average: 0 } });
      ids.add('emoji_slider_sticker');
    } else if (!skipInteractive && s.type === 'question') {
      questions.push({ ...base, is_sticker: true, question_sticker: { question_id: rid(), question: s.data.question || 'Ask me a question', question_type: 'text', background_color: '#ffffff', text_color: '#000000', viewer_can_interact: false } });
      ids.add('question_sticker_ama');
    }
  }
  // Reshared story: its owner's name on the card links to their profile.
  const rp = state.repost;
  if (rp?.box && rp.userId) {
    mentions.push({ x: round(rp.box.cx), y: round(rp.box.cy), z: 0, width: round(rp.box.w), height: round(rp.box.h), rotation: 0, type: 'mention', user_id: String(rp.userId), is_sticker: false, display_type: 'mention_username' });
    ids.add('mention_sticker');
  }
  const now = String(Math.floor(Date.now() / 1000));
  const f = {
    source_type: '4',
    configure_mode: '1',
    caption: '',
    capture_type: 'normal',
    client_shared_at: now,
    client_timestamp: now,
  };
  if (mentions.length) f.reel_mentions = JSON.stringify(mentions);
  if (hashtags.length) f.story_hashtags = JSON.stringify(hashtags);
  if (locations.length) f.story_locations = JSON.stringify(locations);
  if (links.length) {
    // Link sticker (experimental): the first link is also sent as a story CTA.
    f.story_link_stickers = JSON.stringify(links);
    f.story_cta = JSON.stringify([{ links: [{ linkType: 1, webUri: links[0].url, androidClass: '', package: '', deeplinkUri: '', callToActionTitle: '', redirectUri: null, leadGenFormId: '', igUserId: '', appInstallObjectiveInvalidationBehavior: null }] }]);
  }
  if (polls.length) f.story_polls = JSON.stringify(polls);
  if (sliders.length) f.story_sliders = JSON.stringify(sliders);
  if (questions.length) f.story_questions = JSON.stringify(questions);
  if ($('close-friends').checked) f.audience = 'besties';
  // Instagram music sticker (experimental): tells Instagram which licensed
  // track and which 15 s window is used, so the story shows the song credit.
  const m = state.music;
  if (m?.kind === 'ig' && $('a-sticker').checked) {
    const t = m.track;
    const { start, len } = musicWindow();
    const b = musicSticker()?.box || { cx: 0.5, cy: 0.15, w: 0.5, h: 0.06 };
    const params = {
      audio_asset_id: t.id,
      ...(t.cluster && { audio_cluster_id: t.cluster }),
      audio_asset_start_time_in_ms: Math.round(start * 1000),
      derived_content_start_time_in_ms: 0,
      overlap_duration_in_ms: Math.round(len * 1000),
      product: 'story_camera_music_overlay_post_capture',
      song_name: t.title,
      artist_name: t.artist,
      browse_session_id: state.browseSession,
    };
    f.music_params = JSON.stringify(params);
    f.story_music_stickers = JSON.stringify([{
      x: round(b.cx), y: round(b.cy), z: 0, width: round(b.w), height: round(b.h), rotation: 0,
      type: 'music', is_sticker: true, display_type: 'none', ...params,
    }]);
    ids.add('music_sticker_' + t.id);
  }
  if (ids.size) f.story_sticker_ids = [...ids].join(',');
  return f;
}

function setBusy(b, text = '') {
  state.busy = b;
  $('post').disabled = b;
  $('download').disabled = b;
  $('progress').textContent = text;
}

async function postStory() {
  if (state.busy) return;
  if (!state.img && !state.stickers.length) return log('error', 'Add an image or at least one sticker first.');
  redraw(); // make sure sticker boxes are current
  const fields = buildFields();
  const dry = $('dry').checked;
  setBusy(true, 'Preparing…');
  try {
    if (dry) {
      log('ok', `Dry run – ${state.music ? 'video' : 'photo'} story fields:`, fields);
      return;
    }
    const send = async (f) => {
      if (state.music) return call('postVideo', { video: videoDataUrl, cover: videoCover, w: VW, h: VH, durationMs: videoMs, fields: f });
      return call('postPhoto', { image: exportPhoto(), w: W, h: H, fields: f });
    };
    let videoDataUrl, videoCover, videoMs;
    if (state.music) {
      const v = await renderVideo((p) => setBusy(true, `Rendering video… ${Math.round(p * 100)}%`));
      setBusy(true, 'Uploading video…');
      videoDataUrl = await blobToDataUrl(v.blob); videoCover = v.cover; videoMs = v.durationMs;
    } else setBusy(true, 'Uploading photo…');
    let r = await send(fields);
    const hasInteractive = state.stickers.some((s) => ['poll', 'question', 'slider', 'link'].includes(s.type));
    if (!r?.ok && hasInteractive) {
      log('error', 'Instagram refused the tappable poll/question/slider/link – posting the story with the stickers drawn on the image only.', r?.response);
      setBusy(true, 'Retrying without tappable stickers…');
      r = await send(buildFields(true));
    }
    if (!r?.ok) log('error', `❌ Post failed: ${r?.error}`, r?.response);
    else {
      log('ok', `✅ Story posted! media id ${r.mediaId}`);
      if (state.stickers.some((s) => s.type === 'link')) {
        log(r.linkKept ? 'ok' : 'error', r.linkKept
          ? '🔗 Instagram kept the link – tapping the sticker on the story opens it.'
          : '⚠️ Instagram did not report a tappable link on this story (account may not be eligible). The link is drawn on the image only – tapping it will not open anything.');
      }
    }
  } catch (e) {
    log('error', `❌ ${e.message || e}`);
  } finally {
    setBusy(false);
  }
}
$('post').onclick = () => (state.mode === 'post' ? publishPost() : postStory());

$('download').onclick = async () => {
  if (state.busy) return;
  if (state.mode === 'post') return downloadPost();
  setBusy(true, 'Preparing file…');
  try {
    const a = document.createElement('a');
    if (state.music) {
      const v = await renderVideo((p) => setBusy(true, `Rendering video… ${Math.round(p * 100)}%`));
      a.href = URL.createObjectURL(v.blob);
      a.download = 'story.mp4';
    } else {
      a.href = exportPhoto();
      a.download = 'story.jpg';
    }
    a.click();
  } catch (e) {
    log('error', e.message || String(e));
  } finally {
    setBusy(false);
  }
};

// ---------------------------------------------------------------- emoji, photo stickers, drawing, interactive

document.querySelectorAll('#emoji-grid .emoji-btn').forEach((b) => (b.onclick = () => addSticker('emoji', b.dataset.emoji)));

$('sticker-img').onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !f.type.startsWith('image/')) return;
  readImage(f).then((img) => addSticker('image', 'Photo', { img })).catch((err) => log('error', err.message));
};

$('draw-on').onchange = (e) => {
  state.drawing = e.target.checked;
  $('draw-opts').hidden = !state.drawing;
  canvas.classList.toggle('drawing', state.drawing);
  if (state.drawing) { state.selected = -1; redraw(); }
};
$('draw-color').oninput = (e) => ($('draw-color-hex').textContent = e.target.value);
$('draw-undo').onclick = () => { state.strokes.pop(); redraw(); };
$('draw-clear').onclick = () => { state.strokes = []; redraw(); };

let iKind = 'poll';
document.querySelectorAll('#itabs button').forEach((b) => {
  b.onclick = () => {
    iKind = b.dataset.i;
    setSegment('itabs', 'i', iKind);
    $('i-opts').hidden = iKind !== 'poll';
    $('i-emoji-row').hidden = iKind !== 'slider';
    $('i-q-lbl').textContent = iKind === 'question' ? 'Prompt' : 'Question';
    $('i-q').placeholder = iKind === 'question' ? 'Ask me a question' : iKind === 'slider' ? 'How much do you like it?' : 'Ask something…';
  };
});
$('ix-add').onclick = () => {
  const question = $('i-q').value.trim();
  if (iKind !== 'question' && !question) return log('error', 'Type the question first.');
  const data = { question, a: $('i-a').value.trim(), b: $('i-b').value.trim(), emoji: $('i-emoji').value.trim() };
  const s = addSticker(iKind, { poll: 'Poll', question: 'Question', slider: 'Slider' }[iKind], data);
  s.y = 0.5; redraw();
  $('i-q').value = '';
};

// Link sticker: a tappable "🔗 domain" pill that opens a web address.
$('link-add').onclick = () => {
  let raw = $('link-url').value.trim();
  if (!raw) return log('error', 'Type the link first.');
  if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  let u;
  try { u = new URL(raw); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw 0; }
  catch { return log('error', `"${raw}" is not a valid web address.`); }
  const custom = $('link-text').value.trim();
  const s = addSticker('link', '🔗 ' + (custom || u.hostname.replace(/^www\./, '')).toUpperCase(), { url: u.href });
  s.y = 0.7; redraw();
  $('link-url').value = ''; $('link-text').value = '';
};
function openSelectedLink() {
  const s = state.stickers[state.selected];
  if (s?.type === 'link') window.open(s.data.url, '_blank', 'noopener,noreferrer');
}
$('sel-open').onclick = openSelectedLink;
canvas.addEventListener('dblclick', openSelectedLink);
$('link-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('link-add').click(); });

// ---------------------------------------------------------------- init

// Segmented buttons: one tab stop per group (roving tabindex) + arrow keys.
function syncRoving() {
  document.querySelectorAll('.segmented').forEach((g) => {
    g.querySelectorAll('button').forEach((b) => (b.tabIndex = b.classList.contains('active') ? 0 : -1));
  });
}
document.addEventListener('click', (e) => { if (e.target.closest?.('.segmented')) setTimeout(syncRoving); });
document.addEventListener('keydown', (e) => {
  const b = e.target.closest?.('.segmented button');
  if (!b || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const all = [...b.parentElement.querySelectorAll('button')];
  let i = all.indexOf(b);
  i = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
  e.preventDefault();
  all[i].focus();
  all[i].click();
});
syncRoving();

// Keyboard access for result lists.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.results li[tabindex]')) {
    e.preventDefault();
    e.target.click();
  }
});

$('overlay').onchange = (e) => { state.overlay = e.target.checked; redraw(); };

// ---------------------------------------------------------------- Instagram phone view
// Shows the real instagram.com inside the phone frame. Better Instagram Website also sends
// its Instagram requests through this frame, so no separate tab is needed.

let igFrame = null;
function showView(v) {
  document.querySelectorAll('#viewtabs button').forEach((x) => {
    x.classList.toggle('active', x.dataset.v === v);
    x.setAttribute('aria-checked', String(x.dataset.v === v));
  });
  $('drop').hidden = v !== 'editor';
  $('ig-wrap').hidden = v !== 'ig';
  $('phone-meta').style.visibility = v === 'editor' ? '' : 'hidden';
  document.body.classList.toggle('ig-mode', v === 'ig');
  try { localStorage.setItem('biw-view', v); } catch {} // reopen on the last used tab
}
document.querySelectorAll('#viewtabs button').forEach((b) => (b.onclick = () => showView(b.dataset.v)));
// Alt+1 / Alt+2 switch between the Instagram and Create story tabs.
document.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || !['1', '2'].includes(e.key)) return;
  e.preventDefault();
  showView(e.key === '1' ? 'ig' : 'editor');
  syncRoving();
});

async function startPhone() {
  if (!IS_EXT) {
    $('ig-msg').innerHTML = '<svg class="i"><use href="#i-logo"/></svg><strong>Instagram appears here</strong>'
      + '<span>Load Better Instagram Website as a browser extension to browse Instagram here.</span>'
      + '<button class="btn tonal" type="button" id="ig-back">Go to Create story</button>';
    $('ig-back').onclick = () => showView('editor');
    return;
  }
  let editorTab;
  try {
    editorTab = await new Promise((resolve, reject) => {
      chrome.tabs.getCurrent((tab) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(tab);
      });
    });
  } catch (e) {
    const error = `Could not get the editor tab: ${e?.message || e}`;
    $('ig-msg').textContent = error;
    log('error', `Phone view unavailable: ${error}`);
    return;
  }
  if (!Number.isInteger(editorTab?.id)) {
    const error = 'Could not determine the editor tab for Instagram phone view.';
    $('ig-msg').textContent = error;
    log('error', error);
    return;
  }
  const r = await chrome.runtime.sendMessage({
    to: 'bg', cmd: 'enablePhone', args: { tabId: editorTab.id },
  }).catch((e) => ({ ok: false, error: String(e) }));
  if (!r?.ok) {
    $('ig-msg').textContent = 'Could not embed Instagram – using an instagram.com tab instead.';
    log('error', `Phone view unavailable: ${r?.error}`);
    return;
  }
  igFrame = document.createElement('iframe');
  igFrame.name = 'ss-phone';
  igFrame.src = 'https://www.instagram.com/';
  igFrame.title = 'Instagram';
  igFrame.allow = 'autoplay; clipboard-write; fullscreen';
  $('ig-wrap').appendChild(igFrame);
  igFrame.onload = () => { $('ig-msg').hidden = true; };
}
if (IS_EXT) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'phone-status') return;
    chrome.tabs.getCurrent((t) => {
      if (t?.id !== msg.tabId) return;
      if (msg.loggedIn) { const st = $('status'); st.textContent = 'Logged in to Instagram'; st.className = 'pill ok'; st.title = st.textContent; }
      log(msg.loggedIn ? 'ok' : 'error', msg.loggedIn
        ? 'Instagram connected inside the phone – requests go through it.'
        : 'Instagram in the phone is not logged in – log in there (Instagram tab above) or at instagram.com.');
    });
  });
  // "Add to your story" button added under story mentions in Messages (bridge.js).
  let myTabId = null;
  chrome.tabs.getCurrent((t) => (myTabId = t?.id ?? null));
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type !== 'repost-from-page' || !sender.tab || sender.frameId === 0 || sender.tab.id !== myTabId) return false;
    repostFromPage(msg).then(sendResponse, (e) => sendResponse({ ok: false, message: String(e?.message || e) }));
    return true; // answer the button when done
  });
}

// ---------------------------------------------------------------- stories you're tagged in
// Lists stories where someone mentioned you, and loads one into the story
// editor (blurred backdrop + the story + a tappable @mention of its owner),
// ready to share like Instagram's "Add to your story".

const tagPanel = $('tag-panel');
let tagItems = [], tagLoading = false;

function timeAgo(sec) {
  if (!sec) return '';
  const d = Math.max(0, Date.now() / 1000 - sec);
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  return `${Math.floor(d / 86400)} d ago`;
}

function setTagPanel(open) {
  tagPanel.hidden = !open;
  $('ig-tags').setAttribute('aria-expanded', String(open));
  if (open) { renderMentions(); loadMentions(); }
}
$('ig-tags').onclick = () => setTagPanel(tagPanel.hidden);
$('tag-close').onclick = () => setTagPanel(false);
$('tag-refresh').onclick = () => loadMentions();
tagPanel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); setTagPanel(false); $('ig-tags').focus(); } });

async function loadMentions() {
  if (tagLoading) return;
  tagLoading = true;
  $('tag-refresh').disabled = true;
  if (!tagItems.length) $('tag-status').textContent = 'Looking for stories that mention you…';
  const r = await call('storyMentions');
  tagLoading = false;
  $('tag-refresh').disabled = false;
  if (!r?.ok) {
    $('tag-status').textContent = `Could not load mentions: ${r?.error || 'no answer from Instagram'}`;
    log('error', `Tagged stories: ${r?.error}`);
    return;
  }
  tagItems = r.items || [];
  renderMentions();
}

function renderMentions() {
  const list = $('tag-list');
  list.textContent = '';
  const live = tagItems.filter((m) => !m.expired);
  const badge = $('ig-tags-count');
  badge.hidden = !live.length;
  badge.textContent = String(live.length);
  if (tagLoading && !tagItems.length) return;
  $('tag-status').textContent = tagItems.length
    ? `${live.length} active stor${live.length === 1 ? 'y' : 'ies'} mention you. Add one to your story, then edit and share it.`
    : 'No recent stories mention you. They show up here while the story is live (24 hours).';
  for (const m of tagItems) {
    const li = document.createElement('li');
    li.className = 'tag-item' + (m.expired ? ' expired' : '');
    const thumb = document.createElement('div');
    thumb.className = 'tag-thumb';
    const img = document.createElement('img');
    img.src = m.imageUrl; img.alt = `Story by @${m.username}`; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    thumb.appendChild(img);
    if (m.isVideo || m.expired) {
      const k = document.createElement('span');
      k.className = 'kind';
      k.textContent = m.expired ? 'Expired' : 'Video';
      thumb.appendChild(k);
    }
    const who = document.createElement('div');
    who.className = 'tag-who';
    if (m.pic) { const p = document.createElement('img'); p.src = m.pic; p.alt = ''; p.referrerPolicy = 'no-referrer'; who.appendChild(p); }
    const name = document.createElement('span'); name.textContent = '@' + m.username; who.appendChild(name);
    const when = document.createElement('div');
    when.className = 'tag-when';
    when.textContent = timeAgo(m.takenAt);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn filled small';
    btn.textContent = 'Add to your story';
    btn.title = 'Post it exactly as they posted it, with its original sound';
    btn.onclick = () => exactRepost(m, btn);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn text small';
    edit.textContent = 'Edit first';
    edit.title = 'Open it in Create story to change it before sharing';
    edit.onclick = () => repostMention(m, edit);
    li.append(thumb, who, when, btn, edit);
    list.appendChild(li);
  }
}

// Status over the Instagram tablet: the Activity log is hidden in that view,
// so repost progress and errors are shown here too.
let toastTimer;
function toast(text, level = 'info', sticky = false) {
  const t = $('ig-toast');
  clearTimeout(toastTimer);
  t.textContent = text;
  t.className = 'ig-toast ' + level;
  t.hidden = false;
  if (!sticky) toastTimer = setTimeout(() => (t.hidden = true), level === 'error' ? 9000 : 4000);
}
function say(level, text, data) {
  log(level, text, data);
  toast(text.replace(/^[✅❌]\s*/, ''), level, level === 'info');
}

// From the button in Messages: find the full-size original of that story –
// in your mentions list, or else among the poster's live stories.
async function repostFromPage(info) {
  const file = (u) => { try { return new URL(u).pathname.split('/').pop(); } catch { return ''; } };
  const f = file(info.src);
  const user = (info.username || '').toLowerCase();
  const pick = (items) => (info.storyId && items.find((i) => i.id === info.storyId)) || (f && items.find((i) => file(i.imageUrl) === f));
  say('info', `Finding the original story${user ? ` from @${user}` : ''}…`);

  // Already in your mentions list?
  let m = pick(tagItems);
  if (!m) {
    const r = await call('findStory', { storyId: info.storyId, src: info.src, username: user, threadId: info.threadId });
    if (r?.ok) m = r.item;
    else {
      say('error', r?.error || "Couldn't get the original story file.", r?.tried);
      return { ok: false, message: 'Open the story first' };
    }
  }
  return exactRepost(m);
}

// Post the story exactly as its owner posted it: the original file
// (video with their own audio, or the photo), untouched, plus a mention of
// them so they're credited and notified. Nothing is redrawn or added.
// Returns { ok, message } for the button that asked.
async function exactRepost(m, btn = document.createElement('button')) {
  if (state.busy) { say('error', 'Still busy with the last post – wait a moment.'); return { ok: false, message: 'Busy' }; }
  const video = !!(m.isVideo && m.videoUrl);
  if (!video && m.lowRes) { say('error', `Only a small preview of @${m.username}'s story is available. Tap the story to open it, then press Add to your story there.`); return { ok: false, message: 'Open the story first' }; }
  const ask = `Post @${m.username}'s story to your story exactly as they posted it${video ? ' (with its original sound)' : ''}?`
    + (m.expired ? '\n\nIt is over 24 hours old, so Instagram may already have removed the file.' : '');
  if (!confirm(ask)) {
    toast('Cancelled.');
    return { ok: false, message: 'Cancelled' };
  }
  const old = btn.textContent;
  let result = { ok: false, message: 'Failed' };
  btn.disabled = true;
  const step = (t) => { setBusy(true, t); toast(t, 'info', true); };
  step('Downloading their story…');
  try {
    const get = async (url, what) => {
      const res = await fetch(url, { referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(res.status === 403 || res.status === 404
        ? `Instagram no longer has the ${what} (HTTP ${res.status}) – the story has probably expired or been deleted`
        : `Instagram returned HTTP ${res.status} for the ${what}`);
      return res.blob();
    };
    // Cover / photo as JPEG (Instagram's upload wants JPEG; the pixels are not changed).
    const asJpeg = async (blob) => {
      if (blob.type === 'image/jpeg') return blobToDataUrl(blob);
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      return c.toDataURL('image/jpeg', 0.95);
    };
    const imgBlob = await get(m.imageUrl, 'story image');
    const imgData = await asJpeg(imgBlob);
    const { width: iw, height: ih } = await createImageBitmap(imgBlob);

    let userId = m.userId;
    if (!userId) userId = (await call('userInfo', { username: m.username }))?.userId || '';
    const now = String(Math.floor(Date.now() / 1000));
    const fields = { source_type: '4', configure_mode: '1', caption: '', capture_type: 'normal', client_shared_at: now, client_timestamp: now };
    if (userId) {
      fields.reel_mentions = JSON.stringify([{ x: 0.5, y: 0.08, z: 0, width: 0.4, height: 0.05, rotation: 0, type: 'mention', user_id: String(userId), is_sticker: false, display_type: 'mention_username' }]);
      fields.story_sticker_ids = 'mention_sticker';
    }
    if ($('close-friends').checked) fields.audience = 'besties';

    let r;
    if (video) {
      step('Downloading their video…');
      const vBlob = await get(m.videoUrl, 'story video');
      // Real size and length from the file itself.
      const meta = await new Promise((ok, bad) => {
        const v = document.createElement('video');
        v.preload = 'metadata'; v.muted = true;
        v.onloadedmetadata = () => ok({ w: v.videoWidth, h: v.videoHeight, ms: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0 });
        v.onerror = () => bad(new Error('Could not read the story video'));
        v.src = URL.createObjectURL(vBlob);
      });
      const durationMs = meta.ms || m.durationMs || 15000;
      log('info', `Original video: ${meta.w}×${meta.h}, ${(durationMs / 1000).toFixed(1)} s, ${(vBlob.size / 1024 / 1024).toFixed(2)} MB`);
      if ($('dry').checked) { say('ok', 'Dry run – would post the original video (nothing was posted).', fields); return (result = { ok: true, message: 'Dry run' }); }
      step('Posting to your story…');
      r = await call('postVideo', { video: await blobToDataUrl(vBlob), cover: imgData, w: meta.w || m.videoWidth, h: meta.h || m.videoHeight, durationMs, fields });
    } else {
      if ($('dry').checked) { say('ok', `Dry run – would post the original photo (${iw}×${ih}); nothing was posted.`, fields); return (result = { ok: true, message: 'Dry run' }); }
      step('Posting to your story…');
      r = await call('postPhoto', { image: imgData, w: iw, h: ih, fields });
    }
    if (r?.ok) {
      say('ok', `✅ Added @${m.username}'s story to your story.`);
      log('info', `media id ${r.mediaId}`);
      btn.textContent = 'Added ✓';
      result = { ok: true, message: 'Added ✓' };
    } else say('error', `❌ Repost failed: ${r?.error}`, r?.response);
  } catch (e) {
    say('error', `❌ Could not repost @${m.username}'s story: ${e.message || e}`);
  } finally {
    setBusy(false);
    btn.disabled = false;
    if (btn.textContent !== 'Added ✓') btn.textContent = old;
  }
  return result;
}

async function repostMention(m, btn = document.createElement('button')) {
  if (state.busy) return;
  if (state.mode === 'story' && (state.img || state.stickers.length || state.strokes.length)
      && !confirm('Replace the story you are editing with this one?')) return;
  const oldLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Loading…';
  try {
    const res = await fetch(m.imageUrl, { referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`Instagram returned HTTP ${res.status} for the story image`);
    const toImage = (blob) => new Promise((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Could not read the story image'));
      i.src = URL.createObjectURL(blob);
    });
    const img = await toImage(await res.blob());
    // Profile picture for the card header. The story data often lacks it, so
    // look the profile up; without one the card shows the first letter.
    let avatar = null, userId = m.userId;
    const loadPic = async (url) => {
      try {
        const pr = await fetch(url, { referrerPolicy: 'no-referrer' });
        return pr.ok ? await toImage(await pr.blob()) : null;
      } catch { return null; }
    };
    if (m.pic) avatar = await loadPic(m.pic);
    if (!avatar || !userId) {
      const u = await call('userInfo', { username: m.username });
      if (u?.ok) {
        userId = userId || u.userId;
        if (!avatar && u.pic) avatar = await loadPic(u.pic);
      }
      if (!avatar) log('error', `Couldn't load @${m.username}'s profile picture – the card shows their initial instead.`);
    }
    setMode('story');
    if (state.music) $('a-clear').click(); // drop music from the previous story
    Object.assign(state, {
      img, fit: 'contain', zoom: 0.8, offX: 0, offY: 0.015, stickers: [], strokes: [], selected: -1,
      repost: { username: m.username, userId, avatar, box: null },
    });
    $('fit').value = 'contain';
    $('zoom').value = '0.8';
    setTagPanel(false);
    showView('editor');
    redraw();
    // The story's song, from the same point in the track it played.
    if (m.music?.url) {
      btn.textContent = 'Loading song…';
      document.querySelector('#mtabs [data-m=file]').click();
      $('a-label').checked = true;
      await pickTrack(m.music);
      const lens = [...$('a-len').options].map((o) => +o.value);
      const want = (m.music.lengthMs || 15000) / 1000;
      $('a-len').value = String(lens.find((l) => l >= want - 0.5) || lens[lens.length - 1]);
      updateStartLabel();
      const ms = musicSticker();
      if (ms) { ms.y = 0.86; ms.scale = 0.7; redraw(); }
    }
    log('ok', `Loaded @${m.username}'s story as a reshare (their name on it links to their profile). Drag to move it, Zoom to resize, then press Share story.`
      + (m.music?.url ? ` Its song "${m.music.title}" is added too.` : '')
      + (m.isVideo ? ' It is a video, so its cover frame is used as a photo.' : '')
      + (m.lowRes ? ' Only a small preview was available, so it may look soft.' : ''));
  } catch (e) {
    log('error', `Could not load @${m.username}'s story: ${e.message || e}`);
  } finally {
    btn.disabled = false;
    btn.textContent = oldLabel;
  }
}

// Full screen: only the Instagram tablet view, on a black background (like F11,
// via the browser's Fullscreen API; Esc leaves). The frame is not moved, so
// Instagram does not reload.
function syncFullBtn() {
  const on = document.fullscreenElement === $('ig-wrap');
  $('ig-full-lbl').textContent = on ? 'Exit full screen' : 'Full screen';
  $('ig-full').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  $('ig-full').querySelector('use').setAttribute('href', on ? '#i-fullscreen-exit' : '#i-fullscreen');
}
$('ig-full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('ig-wrap').requestFullscreen({ navigationUI: 'hide' });
  } catch (e) { log('error', `Full screen not available: ${e.message || e}`); }
};
document.addEventListener('fullscreenchange', syncFullBtn);

// M3 app bar: tint when content scrolls underneath.
addEventListener('scroll', () => document.querySelector('.app-bar').classList.toggle('scrolled', scrollY > 4), { passive: true });

// ---------------------------------------------------------------- Story / Post modes
// Each mode keeps its own slides; a post can have up to 10 (carousel).

const SLIDE_KEYS = ['img', 'fit', 'zoom', 'offX', 'offY', 'bgColor', 'repost', 'stickers', 'strokes'];
const blankSlide = () => ({ img: null, fit: 'cover', zoom: 1, offX: 0, offY: 0, bgColor: '#111111', repost: null, stickers: [], strokes: [] });
const ASPECTS = { '4:5': [1080, 1350], '1:1': [1080, 1080], '1.91:1': [1080, 566] };
const modes = {
  story: { slides: [blankSlide()], cur: 0 },
  post: { slides: [blankSlide()], cur: 0, aspect: '4:5', location: null },
};
let addingSlide = false;

function saveSlide() {
  const m = modes[state.mode];
  SLIDE_KEYS.forEach((k) => (m.slides[m.cur][k] = state[k]));
}
function loadSlide(i) {
  const m = modes[state.mode];
  m.cur = i;
  SLIDE_KEYS.forEach((k) => (state[k] = m.slides[i][k]));
  state.selected = -1;
  $('fit').value = state.fit;
  $('zoom').value = state.zoom;
  $('bgcolor').value = state.bgColor;
  $('bgcolor-hex').textContent = state.bgColor;
}
function setCanvasSize(w, h) {
  W = w; H = h;
  canvas.width = w; canvas.height = h;
}
function setSegment(groupId, attr, value) {
  document.querySelectorAll(`#${groupId} button`).forEach((x) => {
    const on = x.dataset[attr] === value;
    x.classList.toggle('active', on);
    x.setAttribute('aria-checked', String(on));
  });
  syncRoving();
}

function setMode(mode) {
  if (mode === state.mode) return;
  saveSlide();
  state.mode = mode;
  const post = mode === 'post';
  document.body.classList.toggle('post-mode', post);
  setSegment('modetabs', 'mode', mode);
  setCanvasSize(...(post ? ASPECTS[modes.post.aspect] : [1080, 1920]));
  loadSlide(modes[mode].cur);
  $('post-lbl').textContent = post ? 'Share post' : 'Share story';
  document.querySelector('#sel-card h2').textContent = post ? 'Selected item' : 'Selected sticker';
  $('download').title = post ? 'Save the post images' : 'Save the story as a file';
  $('file').multiple = post;
  $('drop-sub').textContent = post ? 'or several at once for a carousel' : 'or choose one under Background';
  $('stickers-title').textContent = post ? 'Tags & text' : 'Stickers';
  document.querySelector('#tabs [data-t=mention]').textContent = post ? 'Tag people' : 'Mention';
  $('sticker-help').textContent = post
    ? 'Tag people on the photo (drag the tag to place it). Hashtags go into the caption; Place sets the post location.'
    : 'Press Enter to add. Mentions and hashtags become tappable on the story; text is decorative.';
  q.placeholder = (post ? PLACEHOLDER_POST : PLACEHOLDER)[state.tab];
  // Balance the two control columns: Music is hidden in post mode, so the
  // sticker cards move to the second column there.
  const [col1, col2] = document.querySelectorAll('.controls .col');
  if (post) col2.prepend($('stickers-card'), $('sel-card'));
  else col1.append($('stickers-card'), $('sel-card'));
  renderSlides();
  updatePostChrome();
  redraw();
  log('mode', post ? 'Post · feed photo or carousel' : 'Story');
}
document.querySelectorAll('#modetabs button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

document.querySelectorAll('#aspecttabs button').forEach((b) => {
  b.onclick = () => {
    modes.post.aspect = b.dataset.aspect;
    setSegment('aspecttabs', 'aspect', b.dataset.aspect);
    setCanvasSize(...ASPECTS[b.dataset.aspect]);
    redraw();
  };
});

function readImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`Could not read ${file.name}`));
    img.src = URL.createObjectURL(file);
  });
}

async function addSlidesFromFiles(files, intoCurrent) {
  const imgs = files.filter((f) => f.type.startsWith('image/'));
  if (!imgs.length) return log('error', 'Those files are not images.');
  saveSlide();
  const m = modes.post;
  let first = -1;
  for (const f of imgs) {
    let img;
    try { img = await readImage(f); } catch (e) { log('error', e.message); continue; }
    if (intoCurrent && first < 0 && !m.slides[m.cur].img) {
      m.slides[m.cur].img = img;
      first = m.cur;
    } else {
      if (m.slides.length >= 10) { log('error', 'A carousel can have at most 10 images.'); break; }
      m.slides.push({ ...blankSlide(), img });
      if (first < 0) first = m.slides.length - 1;
    }
    log('info', `Added ${f.name} (${img.naturalWidth}×${img.naturalHeight})`);
  }
  if (first >= 0) loadSlide(first);
  renderSlides();
  updatePostChrome();
  redraw();
}

function renderSlides() {
  const box = $('slides');
  box.innerHTML = '';
  const m = modes.post;
  m.slides.forEach((s, i) => {
    const item = document.createElement('div');
    item.className = 'slide-item';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slide' + (i === m.cur ? ' on' : '');
    b.setAttribute('aria-label', `Slide ${i + 1}`);
    b.setAttribute('aria-pressed', String(i === m.cur));
    if (s.img) { const im = document.createElement('img'); im.src = s.img.src; im.alt = ''; b.appendChild(im); }
    else b.style.background = s.bgColor;
    const n = document.createElement('span'); n.textContent = i + 1; b.appendChild(n);
    b.onclick = () => { saveSlide(); loadSlide(i); renderSlides(); updatePostChrome(); redraw(); box.querySelectorAll('.slide')[i]?.focus(); };
    b.onkeydown = (e) => {
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); moveSlide(i, i + (e.key === 'ArrowLeft' ? -1 : 1)); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && m.slides.length > 1) { e.preventDefault(); e.stopPropagation(); removeSlide(i); } };
    item.appendChild(b);
    if (m.slides.length > 1) {
      item.draggable = true;
      item.ondragstart = (ev) => { ev.dataTransfer.setData('text/x-slide', String(i)); ev.dataTransfer.effectAllowed = 'move'; };
      item.ondragover = (ev) => { if (ev.dataTransfer.types.includes('text/x-slide')) { ev.preventDefault(); item.classList.add('dragover'); } };
      item.ondragleave = () => item.classList.remove('dragover');
      item.ondrop = (ev) => { ev.preventDefault(); ev.stopPropagation(); item.classList.remove('dragover'); const from = +ev.dataTransfer.getData('text/x-slide'); if (Number.isInteger(from)) moveSlide(from, i); };
      for (const [dir, cls, ch] of [[-1, 'l', '◀'], [1, 'r', '▶']]) {
        if (i + dir < 0 || i + dir >= m.slides.length) continue;
        const mv = document.createElement('button');
        mv.type = 'button'; mv.className = 'mv ' + cls; mv.textContent = ch;
        mv.setAttribute('aria-label', `Move slide ${i + 1} ${dir < 0 ? 'earlier' : 'later'}`);
        mv.onclick = () => moveSlide(i, i + dir);
        item.appendChild(mv);
      }
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'x'; x.setAttribute('aria-label', `Remove slide ${i + 1}`); x.title = 'Remove';
      x.innerHTML = '<svg class="i"><use href="#i-close"/></svg>';
      x.onclick = () => removeSlide(i);
      item.appendChild(x);
    }
    box.appendChild(item);
  });
  if (m.slides.length < 10) {
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'slide add'; add.setAttribute('aria-label', 'Add slide');
    add.innerHTML = '<svg class="i"><use href="#i-add"/></svg>';
    add.onclick = () => { addingSlide = true; $('file').click(); };
    box.appendChild(add);
  }
}

function moveSlide(from, to) {
  const m = modes.post;
  if (to < 0 || to >= m.slides.length || from === to) return;
  saveSlide();
  const curSlide = m.slides[m.cur];
  const [s] = m.slides.splice(from, 1);
  m.slides.splice(to, 0, s);
  m.cur = m.slides.indexOf(curSlide);
  renderSlides(); updatePostChrome(); redraw();
  $('slides').querySelectorAll('.slide')[to]?.focus();
  log('info', `Moved slide ${from + 1} to position ${to + 1}`);
}

function removeSlide(i) {
  const m = modes.post;
  saveSlide();
  m.slides.splice(i, 1);
  loadSlide(Math.min(m.cur > i ? m.cur - 1 : m.cur, m.slides.length - 1));
  renderSlides(); updatePostChrome(); redraw();
  $('slides').querySelectorAll('.slide')[Math.min(i, m.slides.length - 1)]?.focus();
}

// Caption, location and the feed chrome around the preview.
function updatePostChrome() {
  const m = modes.post;
  $('post-loc').textContent = m.location ? m.location.name : '';
  const cap = $('caption').value.trim();
  const p = $('post-cap');
  p.textContent = '';
  if (cap) { const b = document.createElement('b'); b.textContent = 'your_account'; p.append(b, cap); }
  const dots = $('post-dots');
  dots.innerHTML = '';
  if (m.slides.length > 1) m.slides.forEach((_, i) => { const d = document.createElement('i'); if (i === m.cur) d.className = 'on'; dots.appendChild(d); });
  $('loc-chip').hidden = !m.location;
  $('loc-add').hidden = !!m.location;
  $('loc-name').textContent = m.location ? m.location.name : '';
}
$('caption').addEventListener('input', () => {
  const v = $('caption').value;
  const tags = (v.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  $('cap-count').textContent = `${v.length} / 2200${tags ? ` · ${tags} hashtag${tags > 1 ? 's' : ''}` : ''}`;
  $('cap-count').style.color = tags > 30 ? 'var(--error)' : '';
  updatePostChrome();
});
function addCaptionHashtag(name) {
  const c = $('caption');
  c.value = (c.value.trimEnd() + ' #' + name).trimStart();
  c.dispatchEvent(new Event('input'));
  log('info', `Added #${name} to the caption`);
}
function setPostLocation(p) {
  modes.post.location = p;
  updatePostChrome();
  log('info', `Post location: ${p.name}`);
}
$('loc-clear').onclick = () => { modes.post.location = null; updatePostChrome(); $('loc-add').focus(); };
$('loc-add').onclick = () => {
  document.querySelector('#tabs [data-t=location]').click();
  $('stickers-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  q.focus();
};
$('overlay').addEventListener('change', (e) => document.body.classList.toggle('no-chrome', !e.target.checked));

// Export every slide that has content.
function exportPostSlides() {
  saveSlide();
  const m = modes.post, cur = m.cur, out = [];
  m.slides.forEach((s, i) => {
    if (!s.img && !s.stickers.length) return;
    loadSlide(i);
    render(ctx, W, H, true); // refresh sticker boxes
    out.push({
      image: exportPhoto(),
      w: W, h: H,
      usertags: s.stickers.filter((t) => t.type === 'usertag').map((t) => ({ user_id: String(t.data.pk), position: [round(t.x), round(t.y)] })),
    });
  });
  loadSlide(cur);
  redraw();
  return out;
}

async function publishPost() {
  if (state.busy) return;
  const images = exportPostSlides();
  if (!images.length) return log('error', 'Add at least one image first.');
  const loc = modes.post.location;
  const payload = {
    caption: $('caption').value,
    location: loc ? { name: loc.name, lat: loc.lat, lng: loc.lng, address: loc.address || '', external_source: 'facebook_places', facebook_places_id: loc.pk } : null,
  };
  if ($('dry').checked) {
    log('ok', `Dry run – ${images.length > 1 ? `carousel of ${images.length}` : 'single photo'} post:`, {
      ...payload, slides: images.map((im) => ({ size: `${im.w}×${im.h}`, usertags: im.usertags })),
    });
    return;
  }
  setBusy(true, `Uploading ${images.length > 1 ? `${images.length} images` : 'photo'}…`);
  try {
    const r = await call('postFeed', { images, ...payload });
    if (r?.ok) log('ok', `✅ Post shared! ${r.code ? `instagram.com/p/${r.code}` : `media id ${r.mediaId}`}`);
    else log('error', `❌ Post failed: ${r?.error}`, r?.response);
  } catch (e) {
    log('error', `❌ ${e.message || e}`);
  } finally {
    setBusy(false);
  }
}

async function downloadPost() {
  const images = exportPostSlides();
  if (!images.length) return log('error', 'Add at least one image first.');
  for (let i = 0; i < images.length; i++) {
    const a = document.createElement('a');
    a.href = images[i].image;
    a.download = images.length > 1 ? `post_${i + 1}.jpg` : 'post.jpg';
    a.click();
    await new Promise((r) => setTimeout(r, 250));
  }
  log('ok', `Saved ${images.length} image${images.length > 1 ? 's' : ''}.`);
}

async function loadPostDemo() {
  logEl.textContent = '';
  setMode('post');
  const mk = (a, b, text) => {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '700 120px system-ui'; x.textAlign = 'center'; x.fillText(text, 540, 700);
    return new Promise((r) => c.toBlob((bl) => r(new File([bl], `${text}.png`, { type: 'image/png' }))));
  };
  await addSlidesFromFiles([await mk('#43cea2', '#185a9d', 'Pokhara'), await mk('#f7971e', '#ffd200', 'Sunset')], true);
  saveSlide(); loadSlide(0);
  const t = addSticker('usertag', 'your.friend', { pk: '1', username: 'your.friend' }); t.x = 0.62; t.y = 0.62;
  $('caption').value = 'Weekend by the lake 🌅 #pokhara #nepal';
  $('caption').dispatchEvent(new Event('input'));
  setPostLocation({ pk: '1', name: 'Pokhara, Nepal', lat: 28.2, lng: 83.9 });
  renderSlides(); redraw();
}

// Demo content for UI review/screenshots (preview mode only, never in the extension).
async function loadDemo() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#ff9a8b'); g.addColorStop(0.5, '#ff6a88'); g.addColorStop(1, '#7f5af0');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '700 150px system-ui'; x.textAlign = 'center';
  x.fillText('Happy', W / 2, 820); x.fillText('Birthday!', W / 2, 990);
  const img = new Image();
  await new Promise((r) => { img.onload = r; img.src = c.toDataURL(); });
  state.img = img;
  const m = addSticker('mention', '@YOUR.FRIEND', { pk: '1', username: 'your.friend' }); m.y = 0.62;
  const h = addSticker('hashtag', '#BIRTHDAY', { name: 'birthday' }); h.y = 0.7; h.style = 'gradient';
  setMusic({ kind: 'file', title: 'Golden hour', artist: '', blobUrl: URL.createObjectURL(toneWav(40)) });
  musicSticker().y = 0.17;
  state.selected = 0;
  redraw();
}

(async () => {
  redraw();
  if (!IS_EXT && new URLSearchParams(location.search).has('demo')) await loadDemo();
  if (!IS_EXT && new URLSearchParams(location.search).get('mode') === 'post') await loadPostDemo();
  // Instagram (tablet view) opens first; the Editor is one tap away. Preview mode starts in the editor.
  let lastView = null;
  try { lastView = localStorage.getItem('biw-view'); } catch {}
  const qView = new URLSearchParams(location.search).get('view');
  showView(qView === 'ig' || qView === 'editor' ? qView : IS_EXT ? (lastView === 'editor' ? 'editor' : 'ig') : 'editor');
  await startPhone();
  const r = await call('whoami');
  const st = $('status');
  if (IS_EXT) {
    const want = chrome.runtime.getManifest().version;
    log('info', `Better Instagram Website ${want}, Instagram tab script ${r?.version || 'unknown'}`);
    if (r?.version && r.version !== want) log('error', 'Version mismatch – refresh the instagram.com tab (F5).');
  }
  if (r?.ok && r.loggedIn) {
    st.textContent = IS_EXT ? 'Logged in to Instagram' : 'Preview mode';
    st.className = 'pill ok';
    loadMentions(); // fills the "Tagged you" badge
  } else {
    st.textContent = 'Not logged in – log in at instagram.com';
    st.className = 'pill bad';
    log('error', 'Not logged in to instagram.com in this browser profile.', r?.error);
  }
  st.title = st.textContent; // still readable when narrow screens show only the dot
  st.setAttribute('role', 'status');
})();
