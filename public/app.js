// Yolo-Wallpapers — full-screen 4K/5K/8K wallpaper slideshow.

const $ = (s) => document.querySelector(s);
const body = document.body;

const COLLECTIONS = [
  ['For you', ''], ['Nature', 'nature'], ['Mountains', 'mountains'], ['Space', 'space'], ['Cars', 'cars'],
  ['City', 'city'], ['Ocean', 'ocean'], ['Anime', 'anime'], ['Minimal', 'minimalism'], ['Abstract', 'abstract'],
  ['Landscape', 'landscape'], ['Night', 'night'], ['Forest', 'forest'], ['Architecture', 'architecture'], ['Digital art', 'digital art'],
];

const DEFAULTS = { source: 'wallhaven', quality: '4k', device: 'auto', sort: 'favorites', cats: 'general', interval: '10', effect: 'zoom', fit: false, q: '' };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('yw.settings') || '{}') };
const save = () => localStorage.setItem('yw.settings', JSON.stringify(settings));
const SOURCE_NAMES = { wallhaven: 'Wallhaven', unsplash: 'Unsplash', pexels: 'Pexels' };
let available = ['wallhaven'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https:\/\//.test(String(u || '')) ? esc(u) : '#');

const state = { items: [], total: 0, index: -1, page: 0, lastPage: 1, seed: null, loading: false, playing: true, gen: 0, front: 'A', timer: null, progressStart: 0 };

// ------------------------------------------------------------------ helpers
const phoneShape = () => matchMedia('(orientation: portrait)').matches;
const device = () => (settings.device === 'auto' ? (phoneShape() ? 'phone' : 'pc') : settings.device);
const mb = (n) => `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB`;
function kLabel(w, h) {
  const long = Math.max(w, h);
  return long >= 7680 ? '8K' : long >= 5120 ? '5K' : long >= 3840 ? '4K' : long >= 2560 ? 'QHD' : 'HD';
}
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ------------------------------------------------------------------ data
async function fetchPage() {
  if (state.loading || state.page >= state.lastPage) return false;
  state.loading = true;
  const gen = state.gen;
  try {
    // Photo sites can return a page with nothing big enough: then look further.
    for (let tries = 0; tries < 4; tries++) {
      const p = new URLSearchParams({ source: settings.source, q: settings.q, quality: settings.quality, device: device(), sort: settings.sort, cats: settings.cats, page: state.page + 1 });
      if (state.seed) p.set('seed', state.seed);
      const res = await fetch(`/api/search?${p}`);
      const data = await res.json();
      if (gen !== state.gen) return false; // a newer search started meanwhile
      if (!res.ok) throw new Error(data.error || 'Search failed');
      const seen = new Set(state.items.map((i) => `${i.from}:${i.id}`));
      const fresh = data.items.filter((i) => !seen.has(`${i.from}:${i.id}`));
      state.items.push(...fresh);
      state.page = data.page || state.page + 1;
      state.lastPage = data.lastPage || state.page;
      state.seed = data.seed || state.seed;
      state.total = settings.source === 'wallhaven' ? data.total || state.items.length : Math.max(state.items.length, 0);
      renderGrid();
      if (fresh.length || state.page >= state.lastPage) return fresh.length > 0;
    }
    return false;
  } catch (e) {
    toast(e.message);
    return false;
  } finally {
    if (gen === state.gen) state.loading = false;
  }
}

async function restart() {
  state.gen++;
  Object.assign(state, { items: [], total: 0, index: -1, page: 0, lastPage: 1, seed: null, loading: false });
  body.classList.toggle('phone', device() === 'phone');
  $('#gridItems').innerHTML = '';
  showLoader('Finding wallpapers…');
  const ok = await fetchPage();
  if (!state.items.length) {
    hideLoader();
    if (ok !== false || !state.loading) toast(`No ${settings.quality.toUpperCase()} wallpapers found${settings.q ? ` for “${settings.q}”` : ''}. Try another search or a lower quality.`, 5000);
    return;
  }
  go(0);
}

// ------------------------------------------------------------------ images
const loaded = new Map(); // url -> Promise<void>
function load(url) {
  if (!loaded.has(url)) {
    loaded.set(url, new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(resolve);
      img.onerror = () => { loaded.delete(url); reject(new Error('Image failed to load')); };
      img.src = url;
    }));
    if (loaded.size > 30) loaded.delete(loaded.keys().next().value);
  }
  return loaded.get(url);
}

function preloadAround(i) {
  for (const j of [i + 1, i + 2]) {
    const it = state.items[j];
    if (it) { load(it.thumb).catch(() => {}); if (j === i + 1) load(it.full).catch(() => {}); }
  }
}

function showLoader(text) {
  $('#loaderText').textContent = text;
  $('#loader').hidden = false;
}
function hideLoader() { $('#loader').hidden = true; }

let showToken = 0;
async function go(i) {
  if (!state.items.length) return;
  if (i < 0) i = 0;
  if (i >= state.items.length) {
    const more = await fetchPage();
    if (!more || i >= state.items.length) { i = 0; toast('Back to the first wallpaper'); }
  }
  const token = ++showToken;
  state.index = i;
  const it = state.items[i];
  stopTimer();

  // Show the small preview at once (blurred), then swap in the full picture.
  const back = state.front === 'A' ? 'B' : 'A';
  const layer = $(`#layer${back}`);
  const img = layer.querySelector('img');
  const bd = layer.querySelector('.backdrop');
  let showedPreview = false;
  // Give the full picture a moment (it is usually preloaded already).
  const fullReady = await Promise.race([load(it.full).then(() => true, () => false), new Promise((r) => setTimeout(() => r(null), 350))]);
  if (token !== showToken) return;
  if (fullReady !== true) {
    showLoader(`Loading ${kLabel(it.width, it.height)} · ${mb(it.size)}…`);
    await load(it.thumb).catch(() => {});
    if (token !== showToken) return;
    img.src = it.thumb;
    img.classList.add('soft');
    showedPreview = true;
  } else {
    img.src = it.full;
    img.classList.remove('soft');
  }
  bd.style.backgroundImage = `url("${it.thumb}")`;
  swapTo(back);
  renderInfo(it);
  markGridCurrent();
  preloadAround(i);
  if (state.items.length - i < 6) fetchPage();

  if (showedPreview) {
    const ok = await load(it.full).then(() => true, () => false);
    if (token !== showToken) return;
    hideLoader();
    if (!ok) { toast('That wallpaper could not be loaded, skipping'); return setTimeout(() => token === showToken && go(i + 1), 800); }
    img.src = it.full;
    img.classList.remove('soft');
  } else hideLoader();
  startTimer();
}

function swapTo(which) {
  const show = $(`#layer${which}`);
  const hide = $(`#layer${which === 'A' ? 'B' : 'A'}`);
  const im = show.querySelector('img');
  im.style.animation = 'none';
  void im.offsetWidth; // restart the slow zoom
  im.style.animation = '';
  show.classList.add('show');
  hide.classList.remove('show');
  state.front = which;
}

// ------------------------------------------------------------------ slideshow
const progressBar = $('#progress div');
function startTimer() {
  stopTimer();
  if (!state.playing) return;
  const ms = Number(settings.interval) * 1000;
  document.documentElement.style.setProperty('--dur', `${ms / 1000 + 1.5}s`);
  state.progressStart = performance.now();
  const tick = () => {
    const f = Math.min(1, (performance.now() - state.progressStart) / ms);
    progressBar.style.width = `${f * 100}%`;
    if (f >= 1) { state.timer = null; go(state.index + 1); return; }
    state.timer = requestAnimationFrame(tick);
  };
  state.timer = requestAnimationFrame(tick);
}
function stopTimer() {
  if (state.timer) cancelAnimationFrame(state.timer);
  state.timer = null;
  progressBar.style.width = '0';
}
function setPlaying(on) {
  state.playing = on;
  body.classList.toggle('playing', on);
  $('#playBtn').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (on) startTimer(); else stopTimer();
  keepAwake(on);
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* not allowed right now */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.playing) keepAwake(true); });

// ------------------------------------------------------------------ info
function renderInfo(it) {
  const k = kLabel(it.width, it.height);
  const badge = $('#resBadge');
  badge.textContent = k;
  badge.className = `badge${k === '8K' ? ' k8' : k === '5K' ? ' k5' : ''}`;
  $('#resText').textContent = `${it.width} × ${it.height}`;
  const sw = it.colors.slice(0, 4).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)).map((c) => `<span class="sw" style="background:${c}"></span>`).join('');
  const a = (url, text) => `<a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const parts = [sw];
  if (it.credit) parts.push(`Photo by ${a(it.credit.url, it.credit.name)} on ${a(it.credit.siteUrl, it.credit.site)}`);
  else {
    parts.push(`${mb(it.size)} · ${esc(it.category)} · ${a(it.page, 'Wallhaven')}`);
    if (/^https?:\/\//.test(it.source || '')) parts.push(`· ${a(it.source, 'source')}`);
  }
  const count = settings.source === 'wallhaven' ? `${(state.index + 1).toLocaleString()} of ${state.total.toLocaleString()}` : `${state.index + 1}`;
  $('#metaText').innerHTML = `${parts.join(' ')} · ${count}`;
  const dl = $('#downloadBtn');
  // The original opens in a new tab: save it from there (long-press on phones).
  dl.href = it.download || it.full;
  dl.target = '_blank';
  dl.rel = 'noopener';
  dl.dataset.track = it.track || '';
}
$('#downloadBtn').addEventListener('click', (e) => {
  const track = e.currentTarget.dataset.track;
  if (track) fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: track }) }).catch(() => {});
});

// ------------------------------------------------------------------ grid
function renderGrid() {
  const box = $('#gridItems');
  const have = box.children.length;
  const frag = document.createDocumentFragment();
  state.items.slice(have).forEach((it, k) => {
    const b = document.createElement('button');
    b.className = 'tile';
    b.dataset.i = have + k;
    b.innerHTML = `<img loading="lazy" alt="" src="${it.thumb}"><span>${kLabel(it.width, it.height)}</span>`;
    b.addEventListener('click', () => { closePanels(); go(have + k); });
    frag.append(b);
  });
  box.append(frag);
  $('#moreBtn').hidden = state.page >= state.lastPage;
  $('#gridTitle').textContent = `${SOURCE_NAMES[settings.source]} · ${settings.q ? `“${settings.q}”` : 'Popular'} · ${settings.quality.toUpperCase()} · ${device() === 'phone' ? 'Phone' : 'PC'}`;
}
function markGridCurrent() {
  document.querySelectorAll('.tile.current').forEach((t) => t.classList.remove('current'));
  document.querySelector(`.tile[data-i="${state.index}"]`)?.classList.add('current');
}

// ------------------------------------------------------------------ settings UI
function renderSettings() {
  document.querySelectorAll('.seg').forEach((seg) => {
    const key = seg.dataset.key;
    const val = String(settings[key]);
    seg.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('on', seg.classList.contains('multi') ? val.split(',').includes(b.value) : b.value === val);
      b.type = 'button';
    });
  });
  body.classList.toggle('fit', !!settings.fit);
  body.classList.toggle('zoom', settings.effect === 'zoom');
  document.querySelectorAll('.seg[data-key="source"] button').forEach((b) => {
    const ok = available.includes(b.value);
    b.disabled = !ok;
    b.title = ok ? '' : 'Needs a free API key (see README)';
  });
  $('#kindsField').hidden = settings.source !== 'wallhaven';
  $('#sourceHint').innerHTML = settings.source === 'wallhaven'
    ? 'Wallpapers come from <a href="https://wallhaven.cc" target="_blank" rel="noopener">Wallhaven</a>, safe-for-work only. They belong to their creators: fine as your own wallpaper; ask the creator before other uses.'
    : `Photos from ${settings.source === 'unsplash' ? '<a href="https://unsplash.com/?utm_source=yolo_wallpapers&utm_medium=referral" target="_blank" rel="noopener">Unsplash</a>' : '<a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a>'}, free to use. Each one shows its photographer. Order: Popular means most relevant${settings.source === 'unsplash' ? ', New means newest' : ''}.`;
  $('#q').value = settings.q;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.q === settings.q));
}

document.querySelectorAll('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const key = seg.dataset.key;
  if (seg.classList.contains('multi')) {
    const set = new Set(String(settings[key]).split(',').filter(Boolean));
    set.has(b.value) ? set.delete(b.value) : set.add(b.value);
    if (!set.size) return toast('Keep at least one kind');
    settings[key] = [...set].join(',');
  } else settings[key] = b.value;
  save();
  renderSettings();
  if (['source', 'quality', 'device', 'sort', 'cats'].includes(key)) restart();
  if (key === 'interval') startTimer();
}));

$('#chips').innerHTML = COLLECTIONS.map(([label, q]) => `<button class="chip" type="button" data-q="${q}">${label}</button>`).join('');
$('#chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip');
  if (!c) return;
  settings.q = c.dataset.q;
  save();
  renderSettings();
  restart();
});
$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  settings.q = $('#q').value.trim();
  save();
  renderSettings();
  $('#q').blur();
  restart();
});

// ------------------------------------------------------------------ panels & buttons
function openPanel(id) {
  closePanels();
  $(id).hidden = false;
  if (id === '#grid') markGridCurrent();
}
function closePanels() { $('#settings').hidden = true; $('#grid').hidden = true; }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePanels));
$('#settingsBtn').addEventListener('click', () => ($('#settings').hidden ? openPanel('#settings') : closePanels()));
$('#gridBtn').addEventListener('click', () => ($('#grid').hidden ? openPanel('#grid') : closePanels()));
$('#moreBtn').addEventListener('click', () => fetchPage());
$('#grid').addEventListener('scroll', (e) => {
  const g = e.currentTarget;
  if (g.scrollTop + g.clientHeight > g.scrollHeight - 400) fetchPage();
});
$('#prevBtn').addEventListener('click', () => go(state.index - 1));
$('#nextBtn').addEventListener('click', () => go(state.index + 1));
$('#playBtn').addEventListener('click', () => setPlaying(!state.playing));
$('#fitBtn').addEventListener('click', () => { settings.fit = !settings.fit; save(); renderSettings(); toast(settings.fit ? 'Whole picture' : 'Fill the screen', 1200); });
$('#fsBtn').addEventListener('click', toggleFullscreen);

function toggleFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else if (el.requestFullscreen || el.webkitRequestFullscreen) (el.requestFullscreen || el.webkitRequestFullscreen).call(el).catch?.(() => {});
  else toast('On iPhone: Share → Add to Home Screen, then open it from there for full screen', 5000);
}

// ------------------------------------------------------------------ idle UI, keys, swipe
let idleTimer;
function wake() {
  body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if ($('#settings').hidden && $('#grid').hidden && document.activeElement !== $('#q')) body.classList.add('idle');
  }, 3000);
}
['mousemove', 'pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, wake, { passive: true }));

addEventListener('keydown', (e) => {
  if (e.target.matches('input')) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.toLowerCase();
  if (k === 'arrowright') go(state.index + 1);
  else if (k === 'arrowleft') go(state.index - 1);
  else if (k === ' ') { e.preventDefault(); setPlaying(!state.playing); }
  else if (k === 'f') toggleFullscreen();
  else if (k === 'g') ($('#grid').hidden ? openPanel('#grid') : closePanels());
  else if (k === 's') ($('#settings').hidden ? openPanel('#settings') : closePanels());
  else if (k === 'z') $('#fitBtn').click();
  else if (k === 'd') $('#downloadBtn').click();
  else if (k === 'i') body.classList.toggle('noinfo');
  else if (k === 'escape') closePanels();
  else if (k === '/') { e.preventDefault(); wake(); $('#q').focus(); }
});

let touch = null;
const stage = $('#stage');
stage.addEventListener('pointerdown', (e) => { touch = { x: e.clientX, y: e.clientY, t: Date.now() }; });
stage.addEventListener('pointerup', (e) => {
  if (!touch) return;
  const dx = e.clientX - touch.x;
  const dy = e.clientY - touch.y;
  const quick = Date.now() - touch.t < 600;
  touch = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) && quick) go(state.index + (dx < 0 ? 1 : -1));
  else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
    // A tap shows the controls; a tap while they show hides them.
    if (!body.classList.contains('idle') && e.pointerType === 'touch') { clearTimeout(idleTimer); body.classList.add('idle'); }
  }
});
stage.addEventListener('dblclick', toggleFullscreen);

// Turning the phone changes which wallpapers fit.
let lastDevice = device();
matchMedia('(orientation: portrait)').addEventListener('change', () => {
  if (settings.device === 'auto' && device() !== lastDevice) { lastDevice = device(); restart(); }
});

// ------------------------------------------------------------------ start
async function start() {
  try {
    available = (await (await fetch('/api/sources')).json()).sources || ['wallhaven'];
  } catch { /* Wallhaven only */ }
  if (!available.includes(settings.source)) settings.source = 'wallhaven';
  renderSettings();
  restart();
}
renderSettings();
setPlaying(true);
wake();
start();
