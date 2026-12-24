// Yolo-Wallpapers, local server: serves the slideshow app and searches
// Wallhaven, Unsplash and Pexels for it. No dependencies; Node 20.6+ (reads
// keys from .env). On Vercel, api/ does the same.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { search, sources, trackUnsplash, wallpaper } from './lib/search.js';

const PORT = Number(process.env.PORT) || 5195;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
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
    if (url.pathname === '/api/search') return send(res, 200, await search(url.searchParams));
    if (url.pathname === '/api/sources') return send(res, 200, { sources: sources() });
    if (url.pathname === '/api/track' && req.method === 'POST') {
      let raw = '';
      for await (const c of req) { raw += c; if (raw.length > 4096) return send(res, 413, { error: 'Too large' }); }
      return send(res, 200, await trackUnsplash(String(JSON.parse(raw || '{}').url || '')));
    }
    if (url.pathname.startsWith('/api/wallpaper/')) {
      const w = await wallpaper(url.pathname.split('/').pop());
      return w ? send(res, 200, w) : send(res, 404, { error: 'Not found' });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(res, url.pathname);
  } catch (e) {
    send(res, e.status || 500, { error: e.message });
  }
}).listen(PORT, HOST, () => console.log(`Yolo-Wallpapers on http://localhost:${PORT}`));
