// Aldea spike renderer: N xterm instances (one visible, WebGL only on it) + canvas 2D village strip.
const IDS = ['t1', 't2'];
const { build } = api.info();
const termsEl = document.getElementById('terms');
const views = {};
let active = null;

function make(id, i) {
  const el = document.createElement('div');
  el.className = 'term';
  termsEl.appendChild(el);
  const term = new Terminal({
    fontFamily: "'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace", fontSize: 14,
    cursorBlink: false, scrollback: 5000, allowProposedApi: true, theme: { background: '#1b1b22' },
    ...(build ? { windowsPty: { backend: 'conpty', buildNumber: build } } : {}), // the reference terminal app f9c2cb6
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(el);
  const v = { id, i, term, fit, el, webgl: null, ptySize: '', rt: 0, state: 'idle', tool: null, lastSel: null, lastSelTs: 0, pasteGuard: 0 };
  views[id] = v;
  term.onData((d) => api.write(id, d));
  term.onBinary((d) => api.write(id, d));
  term.onSelectionChange(() => { const s = term.getSelection(); if (s) { v.lastSel = s; v.lastSelTs = Date.now(); } });
  // Claude emits OSC 52 when a drag-select is released (it owns the mouse): honor it (the reference terminal app 90cbfd4).
  term.parser.registerOscHandler(52, (data) => {
    const b64 = data.slice(data.indexOf(';') + 1);
    if (b64 && b64 !== '?') api.clipWrite(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    return true;
  });
  term.attachCustomKeyEventHandler((ev) => onKey(v, ev));
  // xterm's own paste handler would send the clipboard a second time (the reference terminal app 797abe2)
  el.addEventListener('paste', (ev) => { if (Date.now() - v.pasteGuard < 400) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  return v;
}

function onKey(v, ev) {
  const plain = !ev.shiftKey && !ev.altKey && !ev.metaKey;
  if (ev.ctrlKey && plain && /^Digit[1-9]$/.test(ev.code)) {
    ev.preventDefault();
    if (ev.type === 'keydown') show(IDS[+ev.code.slice(5) - 1]);
    return false;
  }
  // Shift+Enter: swallow keydown/keypress/keyup, write one '\n' (the reference terminal app fcf639b, a049c3b, 0a8dbed)
  if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.isComposing) {
    ev.preventDefault();
    if (ev.type === 'keydown') api.write(v.id, '\n');
    return false;
  }
  // Ctrl+C: copy (and consume) a selection, else let xterm send \x03 (the reference terminal app 6bcafbc)
  if (ev.ctrlKey && plain && ev.code === 'KeyC') {
    if (ev.type !== 'keydown') return true;
    const s = v.term.hasSelection() ? v.term.getSelection() : (Date.now() - v.lastSelTs < 5000 ? v.lastSel : '');
    if (s) { api.clipWrite(s); v.term.clearSelection(); v.lastSel = null; api.mark(`copy ${v.id} ${JSON.stringify(s.slice(0, 60))}`); return false; }
    return true;
  }
  // Ctrl+V: explicit bracketed paste, trailing newline stripped, so a paste never submits (the reference terminal app 4e88a58)
  if (ev.ctrlKey && ev.code === 'KeyV') {
    ev.preventDefault();
    if (ev.type === 'keydown') {
      v.pasteGuard = Date.now();
      api.clipRead().then((txt) => { const c = (txt || '').replace(/[\r\n]+$/, ''); if (c) api.write(v.id, '\x1b[200~' + c + '\x1b[201~'); });
    }
    return false;
  }
  if (ev.type === 'keydown' && !ev.ctrlKey && ev.key.length === 1) v.lastSel = null; // typing invalidates the copy rescue
  return true;
}

// fit + push real dims to the PTY, deduped and debounced (the reference terminal app 26bf545, syncTerm/pushPty)
function sync(v) {
  if (!v || v.el.style.display === 'none') return;
  v.fit.fit();
  const key = v.term.cols + 'x' + v.term.rows;
  if (key === v.ptySize) return;
  v.ptySize = key;
  if (v.webgl) v.webgl.clearTextureAtlas();
  clearTimeout(v.rt);
  v.rt = setTimeout(() => api.resize(v.id, v.term.cols, v.term.rows), 80);
}

function show(id) {
  const v = views[id];
  if (!v || active === id) return;
  const a = views[active];
  if (a) { a.el.style.display = 'none'; a.webgl?.dispose(); a.webgl = null; } // one WebGL context: the visible one
  active = id;
  v.el.style.display = '';
  try {
    const w = new WebglAddon.WebglAddon();
    w.onContextLoss(() => { w.dispose(); v.webgl = null; });
    v.term.loadAddon(w); v.webgl = w;
  } catch (e) { api.mark('webgl-fail ' + e.message); }
  sync(v);
  v.term.focus();
  api.mark(`show ${id}`);
  status(); draw();
}

new ResizeObserver(() => sync(views[active])).observe(termsEl);
api.on('data', ({ id, data }) => views[id]?.term.write(data, () => api.ack(id, data.length)));
api.on('state', ({ id, state, tool }) => { Object.assign(views[id], { state, tool }); status(); draw(); });
api.on('exit', ({ id }) => { views[id].state = 'closed'; status(); });

function status() {
  document.getElementById('status').textContent = IDS.map((id, i) => {
    const v = views[id];
    return `${id === active ? '▶' : ' '} Ctrl+${i + 1} ${v.state}${v.tool && v.state !== 'idle' ? '(' + v.tool + ')' : ''}`;
  }).join('     ');
}

// ---- village: canvas in logical pixels, CSS scales it exactly 3x with nearest-neighbor ----
const S = 3, H = 24;
const cv = document.getElementById('village'), cx = cv.getContext('2d');
const SPR = [
  '................', '......hhhh......', '.....hhhhhh.....', '.....hssssh.....',
  '.....sesses.....', '.....ssssss.....', '......ssss......', '....cccccccc....',
  '...cccccccccc...', '...sccccccccs...', '...sccccccccs...', '.....cccccc.....',
  '.....pppppp.....', '.....pp..pp.....', '.....pp..pp.....', '....bbb..bbb....',
];
const LEGS2 = ['....pp....pp....', '....pp....pp....', '...bbb....bbb...']; // frame 2: stride
const SHIRTS = ['#d05050', '#4f7fd6', '#d6a64f', '#5fb06a'];
function sheet(shirt, gray) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 16;
  const g = c.getContext('2d');
  const pal = { h: '#5a3a1e', s: '#f1c27d', e: '#222', c: shirt, p: '#3b3b6b', b: '#2a1a0e' };
  for (let f = 0; f < 2; f++) {
    const rows = f ? [...SPR.slice(0, 13), ...LEGS2] : SPR;
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch === '.') return;
      g.fillStyle = gray ? '#777' : pal[ch];
      g.fillRect(f * 16 + x, y, 1, 1);
    }));
  }
  return c;
}
const sheets = IDS.map((_, i) => ({ live: sheet(SHIRTS[i % 4]), gray: sheet('', true) }));
const vx = (i) => 6 + i * 26;
function px(x, y, w, h, c) { cx.fillStyle = c; cx.fillRect(x, y, w, h); }
const Z = ['zzzzz', '...z.', '..z..', '.z...', 'zzzzz'];
let tick = 0;
function draw() {
  const w = Math.floor(cv.parentElement.clientWidth / S);
  if (cv.width !== w) { cv.width = w; cv.height = H; cv.style.width = w * S + 'px'; }
  cx.imageSmoothingEnabled = false;
  px(0, 0, w, H, '#2d4a2b');
  px(0, H - 2, w, 2, '#3e6a3a');
  IDS.forEach((id, i) => {
    const v = views[id], x = vx(i);
    let y = 6, frame = 0;
    if (v.state === 'working') { y -= tick % 2; frame = (tick >> 1) % 2; }
    cx.drawImage(v.state === 'closed' ? sheets[i].gray : sheets[i].live, frame * 16, 0, 16, 16, x, y, 16, 16);
    if (id === active) px(x + 3, H - 1, 10, 1, '#fff');
    if (v.state === 'attn' && tick % 4 < 3) { px(x + 7, 0, 2, 3, '#ffd400'); px(x + 7, 4, 2, 1, '#ffd400'); }
    if (v.state === 'idle') {
      const k = tick % 8, zy = Math.max(0, 2 - (k >> 2));
      Z.forEach((r, yy) => [...r].forEach((ch, xx) => ch === 'z' && px(x + 13 + xx + (k >> 2), zy + yy, 1, 1, '#e8e8ff')));
    }
  });
}
cv.addEventListener('click', (e) => {
  const lx = Math.floor(e.offsetX / S);
  const i = IDS.findIndex((_, j) => lx >= vx(j) && lx < vx(j) + 16);
  if (i >= 0) show(IDS[i]);
});
window.__anim = setInterval(() => { if (!document.hidden) { tick++; draw(); } }, 125); // ponytail: always-on 8 fps timer; stop it when nothing animates if idle CPU matters

// test hooks for auto.js
window.__t = {
  active: () => active,
  dump: (id) => { const b = views[id].term.buffer.active, out = []; for (let y = 0; y < b.length; y++) out.push(b.getLine(y).translateToString(true)); return out.join('\n'); },
  villager: (i) => ({ x: (vx(i) + 8) * S, y: cv.getBoundingClientRect().top + 14 * S }),
  select: (id, col, row, len) => views[id].term.select(col, row, len),
};

// boot: show t1, then spawn every PTY at the visible dims (hidden xterms get the same size)
IDS.forEach(make);
IDS.forEach((id) => (views[id].el.style.display = "none"));
show(IDS[0]);
const t1 = views[IDS[0]].term;
IDS.forEach((id) => { views[id].term.resize(t1.cols, t1.rows); views[id].ptySize = t1.cols + 'x' + t1.rows; api.create(id, t1.cols, t1.rows); });
