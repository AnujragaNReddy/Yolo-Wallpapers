// Wallhaven search, shared by the local server (server.js) and the Vercel
// functions (api/). Safe-for-work only, always.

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

export async function wallhaven(url) {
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

export function searchUrl(p) {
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

export const tidy = (w) => ({
  from: 'wallhaven',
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
  download: w.path,
});


/** Search with URLSearchParams from the app; returns what the app shows. */
export async function search(params) {
  const data = await wallhaven(searchUrl(params));
  return { items: (data.data || []).map(tidy), page: data.meta?.current_page, lastPage: data.meta?.last_page, total: data.meta?.total, seed: data.meta?.seed };
}

/** One wallpaper with its tags, or null. */
export async function wallpaper(id) {
  if (!/^[a-z0-9]{6,8}$/.test(id)) throw Object.assign(new Error('Bad id'), { status: 400 });
  const w = (await wallhaven(`${API}/w/${id}`)).data;
  if (!w || w.purity !== 'sfw') return null;
  return { ...tidy(w), tags: (w.tags || []).map((t) => t.name).slice(0, 12), uploader: w.uploader?.username };
}
