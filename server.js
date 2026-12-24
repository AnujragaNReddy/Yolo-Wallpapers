// Yolo-Wallpapers: a tiny server that searches Wallhaven for 4K / 5K / 8K
// wallpapers (safe-for-work only) and serves the full-screen slideshow app.
// No dependencies; Node 18+.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT) || 5195;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const API = 'https://wallhaven.cc/api/v1';
const UA = 'Yolo-Wallpapers/1.0';

// Minimum size per quality and device shape.
const SIZES = {
  hd: { pc: '1920x1080', phone: '1080x1920' },
  '4k': { pc: '3840x2160', phone: '2160x3840' },
  '5k': { pc: '5120x2880', phone: '2880x5120' },
  '8k': { pc: '7680x4320', phone: '4320x7680' },
};
const SORTS = new Set(['favorites', 'toplist', 'date_added', 'random', 'hot', 'views']);
const CATS = { general: 0, anime: 1, people: 2 };

const cache = new Map(); // url -> { at, data }
const CACHE_MS = 10 * 60 * 1000;

async function wallhaven(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  let res;
  // Wallhaven allows 45 searches a minute; when busy, wait and try again.
  for (let attempt = 0; ; attempt++) {
    res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (res.status !== 429 || attempt === 2) break;
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (res.status === 429) throw Object.assign(new Error('Wallhaven is busy (too many requests). Wait a minute.'), { status: 429 });
  if (!res.ok) throw Object.assign(new Error(`Wallhaven answered ${res.status}`), { status: 502 });
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}

function searchUrl(p) {
  const quality = SIZES[p.get('quality')] ? p.get('quality') : '4k';
  const device = p.get('device') === 'phone' ? 'phone' : 'pc';
  const sort = SORTS.has(p.get('sort')) ? p.get('sort') : 'favorites';
  const bits = ['0', '0', '0'];
  for (const c of String(p.get('cats') || 'general').split(',')) if (c in CATS) bits[CATS[c]] = '1';
  const q = new URLSearchParams({
    q: String(p.get('q') || '').slice(0, 100),
    atleast: SIZES[quality][device],
    // Phones: only tall, phone-shaped pictures (near-square ones crop badly).
    ratios: device === 'phone' ? '9x16,9x18,9x19.5,9x20,9x21,10x16' : 'landscape',
    sorting: sort,
    order: 'desc',
    purity: '100', // safe for work only, always
    categories: bits.join('') === '000' ? '100' : bits.join(''),
    page: String(Math.max(1, Math.min(500, Number(p.get('page')) || 1))),
  });
  if (sort === 'toplist') q.set('topRange', ['1w', '1M', '3M', '6M', '1y'].includes(p.get('range')) ? p.get('range') : '1y');
  if (sort === 'random' && /^[a-zA-Z0-9]{6}$/.test(p.get('seed') || '')) q.set('seed', p.get('seed'));
  return `${API}/search?${q}`;
}

const tidy = (w) => ({
  id: w.id,
  width: w.dimension_x,
  height: w.dimension_y,
  size: w.file_size,
  type: w.file_type,
  full: w.path,
  thumb: w.thumbs?.large,
  small: w.thumbs?.small,
  page: w.url,
  source: w.source || '',
  category: w.category,
  colors: w.colors || [],
  views: w.views,
  favorites: w.favorites,
});

// Only Wallhaven's own image files may be downloaded through us.
const FULL = /^https:\/\/w\.wallhaven\.cc\/full\/[a-z0-9]{2}\/wallhaven-[a-z0-9]{6,8}\.(jpg|jpeg|png)$/;

async function download(req, res, url) {
  if (!FULL.test(url)) return send(res, 400, { error: 'Not a Wallhaven image' });
  const up = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!up.ok || !up.body) return send(res, 502, { error: `Download failed (${up.status})` });
  res.writeHead(200, {
    'Content-Type': up.headers.get('content-type') || 'image/jpeg',
    ...(up.headers.get('content-length') ? { 'Content-Length': up.headers.get('content-length') } : {}),
    'Content-Disposition': `attachment; filename="${path.basename(url)}"`,
    'Cache-Control': 'private, max-age=86400',
  });
  for await (const chunk of up.body) if (!res.write(chunk)) await new Promise((r) => res.once('drain', r));
  res.end();
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function serveStatic(res, pathname) {
  const file = path.normalize(path.join(ROOT, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 404, { error: 'Not found' });
  try {
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/search') {
      const data = await wallhaven(searchUrl(url.searchParams));
      return send(res, 200, { items: (data.data || []).map(tidy), page: data.meta?.current_page, lastPage: data.meta?.last_page, total: data.meta?.total, seed: data.meta?.seed });
    }
    if (url.pathname.startsWith('/api/wallpaper/')) {
      const id = url.pathname.split('/').pop();
      if (!/^[a-z0-9]{6,8}$/.test(id)) return send(res, 400, { error: 'Bad id' });
      const data = await wallhaven(`${API}/w/${id}`);
      const w = data.data;
      if (!w || w.purity !== 'sfw') return send(res, 404, { error: 'Not found' });
      return send(res, 200, { ...tidy(w), tags: (w.tags || []).map((t) => t.name).slice(0, 12), uploader: w.uploader?.username });
    }
    if (url.pathname === '/api/download') return await download(req, res, url.searchParams.get('url') || '');
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(res, url.pathname);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.message });
    else res.destroy();
  }
}).listen(PORT, HOST, () => console.log(`Yolo-Wallpapers on http://localhost:${PORT}`));
