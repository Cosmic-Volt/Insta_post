// Story Studio – editor.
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
  stickers: [],              // {type,label,data,x,y,scale,rot,style,box}
  strokes: [],               // freehand drawing: {color,w,hl,pts:[{x,y}]}
  drawing: false,            // draw mode on/off
  selected: -1,
  tab: 'mention',
  music: null,               // chosen music, see setMusic()
  overlay: true,             // show Instagram chrome on the preview
  mode: 'story',             // 'story' | 'post' | 'note'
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

const COLORS = { mention: '#8a3ab9', hashtag: '#e1306c', location: '#5851db', text: '#111111', music: '#111111' };

function drawBackground(c, w, h) {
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
  const what = { usertag: 'People tag', mention: 'Mention · tappable', hashtag: 'Hashtag · tappable', location: 'Location · tappable', text: 'Text', music: 'Song label', emoji: 'Emoji', image: 'Photo sticker', poll: 'Poll', question: 'Question box', slider: 'Emoji slider' }[s.type];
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
  const mentions = [], hashtags = [], locations = [], polls = [], sliders = [], questions = [], ids = new Set();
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
    const hasInteractive = state.stickers.some((s) => ['poll', 'question', 'slider'].includes(s.type));
    if (!r?.ok && hasInteractive) {
      log('error', 'Instagram refused the tappable poll/question/slider – posting the story with the stickers drawn on the image only.', r?.response);
      setBusy(true, 'Retrying without tappable stickers…');
      r = await send(buildFields(true));
    }
    if (r?.ok) log('ok', `✅ Story posted! media id ${r.mediaId}`);
    else log('error', `❌ Post failed: ${r?.error}`, r?.response);
  } catch (e) {
    log('error', `❌ ${e.message || e}`);
  } finally {
    setBusy(false);
  }
}
$('post').onclick = () => (state.mode === 'note' ? publishNote() : state.mode === 'post' ? publishPost() : postStory());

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

// ---------------------------------------------------------------- notes

let noteTrack = null;       // chosen Instagram track, or null
let nTimer, nSeq = 0;

const noteMentions = () => [...new Set([...$('note-text').value.matchAll(/(?:^|\s)@([a-z0-9._]{1,30})/gi)].map((m) => m[1].toLowerCase()))].slice(0, 5);

function updateNotePreview() {
  const text = $('note-text').value.trim();
  const el = $('note-prev-text');
  el.textContent = text || 'Your note';
  el.classList.toggle('empty', !text);
  const song = $('note-prev-song');
  song.hidden = !noteTrack;
  if (noteTrack) song.textContent = `♫ ${noteTrack.title}${noteTrack.artist ? ' · ' + noteTrack.artist : ''}`;
  const men = noteMentions();
  $('note-mentions').textContent = men.length ? `Tagging: ${men.map((m) => '@' + m).join(', ')}` : 'Tag people by typing @username in your note.';
  $('note-count').textContent = `${$('note-text').value.length} / 60`;
  $('note-song').hidden = !noteTrack;
  $('note-song-name').textContent = noteTrack ? `${noteTrack.title}${noteTrack.artist ? ' – ' + noteTrack.artist : ''}` : '';
}
$('note-text').addEventListener('input', updateNotePreview);
$('note-song-clear').onclick = () => { noteTrack = null; updateNotePreview(); };

async function runNoteMusicSearch() {
  const query = $('nq').value.trim();
  const list = $('nresults');
  if (!query) { list.innerHTML = ''; return; }
  const seq = ++nSeq;
  list.innerHTML = '<li class="sub">Searching Instagram music…</li>';
  const r = await call('musicSearch', { query, browseSessionId: state.browseSession });
  if (seq !== nSeq) return;
  list.innerHTML = '';
  if (!r?.ok) {
    list.innerHTML = '<li class="sub">Instagram music not available – see log</li>';
    log('error', r?.error || 'Music search failed');
    return;
  }
  for (const t of r.tracks.slice(0, 15)) {
    const li = document.createElement('li');
    li.tabIndex = 0;
    const txt = document.createElement('div');
    txt.innerHTML = '<div></div><div class="sub"></div>';
    txt.children[0].textContent = t.title;
    txt.children[1].textContent = t.artist;
    li.append(txt);
    li.onclick = () => { noteTrack = t; $('nq').value = ''; list.innerHTML = ''; updateNotePreview(); log('info', `Note music selected: ${t.title}`); };
    list.appendChild(li);
  }
  if (!r.tracks.length) list.innerHTML = '<li class="sub">No songs found</li>';
}
$('nq').addEventListener('input', () => { clearTimeout(nTimer); nTimer = setTimeout(runNoteMusicSearch, 400); });
$('nq').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(nTimer); runNoteMusicSearch(); } });

async function publishNote() {
  if (state.busy) return;
  const text = $('note-text').value.trim();
  if (!text && !noteTrack) return log('error', 'Write a note or choose a song first.');
  const args = { text, audience: +$('note-audience').value, track: noteTrack, mentions: noteMentions() };
  if ($('dry').checked) return log('ok', 'Dry run – note that would be sent:', { ...args, track: noteTrack && { id: noteTrack.id, title: noteTrack.title, artist: noteTrack.artist } });
  setBusy(true, 'Sharing note…');
  try {
    const r = await call('postNote', args);
    if (!r?.ok) return log('error', `❌ Note failed: ${r?.error}`, r?.response);
    log('ok', r.music ? '✅ Note shared with music!' : `✅ Note shared${noteTrack ? ' (song added to the text – Instagram refused the music attachment)' : ''}.`);
  } catch (e) {
    log('error', `❌ ${e.message || e}`);
  } finally {
    setBusy(false);
  }
}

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
// Shows the real instagram.com inside the phone frame. Story Studio also sends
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
  if (v !== 'ig') setExpanded(false);
}
document.querySelectorAll('#viewtabs button').forEach((b) => (b.onclick = () => showView(b.dataset.v)));

async function startPhone() {
  if (!IS_EXT) {
    $('ig-msg').innerHTML = '<svg class="i"><use href="#i-logo"/></svg><strong>Instagram appears here</strong>'
      + '<span>Load Story Studio as a browser extension to browse Instagram here.</span>'
      + '<button class="btn tonal" type="button" id="ig-back">Back to editor</button>';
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
  igFrame.allow = 'autoplay; clipboard-write';
  $('ig-wrap').appendChild(igFrame);
  igFrame.onload = () => { $('ig-msg').hidden = true; $('ig-expand').hidden = false; };
}
if (IS_EXT) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'phone-status') return;
    chrome.tabs.getCurrent((t) => {
      if (t?.id !== msg.tabId) return;
      log(msg.loggedIn ? 'ok' : 'error', msg.loggedIn
        ? 'Instagram connected inside the phone – requests go through it.'
        : 'Instagram in the phone is not logged in – log in there (Instagram tab above) or at instagram.com.');
    });
  });
}

// Full-size Instagram: the same frame grows to fill the window (no reload).
function setExpanded(on) {
  const wrap = $('ig-wrap');
  const was = wrap.classList.contains('expanded');
  wrap.classList.toggle('expanded', on);
  // Behave as a modal dialog while expanded.
  if (on) { wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Instagram'); }
  else { wrap.removeAttribute('role'); wrap.removeAttribute('aria-modal'); wrap.removeAttribute('aria-label'); }
  [document.querySelector('.app-bar'), document.querySelector('.controls'), $('viewtabs'), $('phone-meta')].forEach((el) => (el.inert = on));
  if (on || was) setTimeout(() => $('ig-expand').focus());
  $('ig-expand-lbl').textContent = on ? 'Back to phone' : 'Full size';
  $('ig-expand').title = on ? 'Back to the phone view (Esc)' : 'Show Instagram full size';
  $('ig-expand').setAttribute('aria-expanded', String(on));
  $('ig-expand').querySelector('use').setAttribute('href', on ? '#i-close' : '#i-expand');
}
$('ig-expand').onclick = () => setExpanded(!$('ig-wrap').classList.contains('expanded'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('ig-wrap').classList.contains('expanded')) setExpanded(false); });

// M3 app bar: tint when content scrolls underneath.
addEventListener('scroll', () => document.querySelector('.app-bar').classList.toggle('scrolled', scrollY > 4), { passive: true });

// ---------------------------------------------------------------- Story / Post modes
// Each mode keeps its own slides; a post can have up to 10 (carousel).

const SLIDE_KEYS = ['img', 'fit', 'zoom', 'offX', 'offY', 'bgColor', 'stickers', 'strokes'];
const blankSlide = () => ({ img: null, fit: 'cover', zoom: 1, offX: 0, offY: 0, bgColor: '#111111', stickers: [], strokes: [] });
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
  if (state.mode !== 'note') saveSlide();
  state.mode = mode;
  document.body.classList.toggle('note-mode', mode === 'note');
  setSegment('modetabs', 'mode', mode);
  if (mode === 'note') {
    $('post-lbl').textContent = 'Share note';
    updateNotePreview();
    log('mode', 'Note · text with optional music');
    return;
  }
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
  if (!IS_EXT && new URLSearchParams(location.search).get('view') === 'ig') showView('ig');
  await startPhone();
  const r = await call('whoami');
  const st = $('status');
  if (IS_EXT) {
    const want = chrome.runtime.getManifest().version;
    log('info', `Story Studio ${want}, Instagram tab script ${r?.version || 'unknown'}`);
    if (r?.version && r.version !== want) log('error', 'Version mismatch – refresh the instagram.com tab (F5).');
  }
  if (r?.ok && r.loggedIn) {
    st.textContent = IS_EXT ? 'Logged in to Instagram' : 'Preview mode';
    st.className = 'pill ok';
  } else {
    st.textContent = 'Not logged in – log in at instagram.com';
    st.className = 'pill bad';
    log('error', 'Not logged in to instagram.com in this browser profile.', r?.error);
  }
  st.title = st.textContent; // still readable when narrow screens show only the dot
  st.setAttribute('role', 'status');
})();
