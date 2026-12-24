// Unsplash and Pexels: free photo sites. Each needs a free API key, read from
// the environment (UNSPLASH_ACCESS_KEY, PEXELS_API_KEY) and never sent to the
// browser. Without a key the source is simply not offered.

const UTM = 'utm_source=yolo_wallpapers&utm_medium=referral';
const MIN_LONG = { hd: 1920, '4k': 3840, '5k': 5120, '8k': 7680 };
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

const keys = () => ({ unsplash: process.env.UNSPLASH_ACCESS_KEY || '', pexels: process.env.PEXELS_API_KEY || '' });
export const photoSources = () => Object.entries(keys()).filter(([, k]) => k).map(([id]) => id);

async function getJson(url, headers, name) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`${name} refused the API key`), { status: 502 });
  if (res.status === 429) throw Object.assign(new Error(`${name}'s hourly limit is used up. Try again later or pick another source.`), { status: 429 });
  if (!res.ok) throw Object.assign(new Error(`${name} answered ${res.status}`), { status: 502 });
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}

function opts(p) {
  const quality = MIN_LONG[p.get('quality')] ? p.get('quality') : '4k';
  const device = p.get('device') === 'phone' ? 'phone' : 'pc';
  return {
    quality,
    device,
    q: String(p.get('q') || '').trim().slice(0, 100) || 'wallpaper',
    page: Math.max(1, Math.min(500, Number(p.get('page')) || 1)),
    latest: p.get('sort') === 'date_added',
  };
}

// Big enough for the chosen quality, and the right shape for the device.
function fits(w, h, o) {
  if (Math.max(w, h) < MIN_LONG[o.quality]) return false;
  return o.device === 'phone' ? h >= w * 1.5 : w >= h * 1.3;
}

// The picture we show: resized by the photo site to the quality's size
// (8K = the original), so a 4K screen doesn't load a 60-megapixel file.
function sized(base, w, h, o, sep) {
  if (o.quality === '8k') return base;
  const side = w >= h ? 'w' : 'h';
  return `${base}${sep}${side}=${Math.min(Math.max(w, h), MIN_LONG[o.quality])}`;
}

// ------------------------------------------------------------------ Unsplash
async function unsplash(p) {
  const o = opts(p);
  const q = new URLSearchParams({ query: o.q, orientation: o.device === 'phone' ? 'portrait' : 'landscape', per_page: '30', page: String(o.page), order_by: o.latest ? 'latest' : 'relevant', content_filter: 'high' });
  const data = await getJson(`https://api.unsplash.com/search/photos?${q}`, { Authorization: `Client-ID ${keys().unsplash}`, 'Accept-Version': 'v1' }, 'Unsplash');
  const items = (data.results || []).filter((x) => fits(x.width, x.height, o)).map((x) => ({
    from: 'unsplash',
    id: x.id,
    width: x.width,
    height: x.height,
    size: null,
    full: sized(`${x.urls.raw}&fm=jpg&q=85`, x.width, x.height, o, '&'),
    thumb: x.urls.small,
    page: `${x.links.html}?${UTM}`,
    source: '',
    category: (x.alt_description || x.description || 'photo').slice(0, 60),
    colors: x.color ? [x.color] : [],
    credit: { name: x.user?.name || 'Unknown', url: `${x.user?.links?.html || 'https://unsplash.com'}?${UTM}`, site: 'Unsplash', siteUrl: `https://unsplash.com/?${UTM}` },
    download: `${x.urls.raw}&fm=jpg&q=95`,
    track: x.links.download_location, // Unsplash asks apps to report downloads
  }));
  return { items, page: o.page, lastPage: Math.min(data.total_pages || 1, 500), total: data.total || items.length, seed: null };
}

// Unsplash's rules: when someone downloads, tell Unsplash (with our key).
const TRACK = /^https:\/\/api\.unsplash\.com\/photos\/[A-Za-z0-9_-]{6,20}\/download(\?ixid=[A-Za-z0-9_-]+)?$/;
export async function trackUnsplash(url) {
  if (!keys().unsplash) throw Object.assign(new Error('Unsplash is not set up'), { status: 404 });
  if (!TRACK.test(url)) throw Object.assign(new Error('Bad download link'), { status: 400 });
  await fetch(url, { headers: { Authorization: `Client-ID ${keys().unsplash}` }, signal: AbortSignal.timeout(10000) });
  return { ok: true };
}

// ------------------------------------------------------------------ Pexels
async function pexels(p) {
  const o = opts(p);
  const q = new URLSearchParams({ query: o.q, orientation: o.device === 'phone' ? 'portrait' : 'landscape', size: 'large', per_page: '40', page: String(o.page) });
  const data = await getJson(`https://api.pexels.com/v1/search?${q}`, { Authorization: keys().pexels }, 'Pexels');
  const items = (data.photos || []).filter((x) => fits(x.width, x.height, o)).map((x) => ({
    from: 'pexels',
    id: String(x.id),
    width: x.width,
    height: x.height,
    size: null,
    full: sized(`${x.src.original}?auto=compress&cs=tinysrgb`, x.width, x.height, o, '&'),
    thumb: x.src.medium,
    page: x.url,
    source: '',
    category: (x.alt || 'photo').slice(0, 60),
    colors: x.avg_color ? [x.avg_color] : [],
    credit: { name: x.photographer || 'Unknown', url: x.photographer_url || 'https://www.pexels.com', site: 'Pexels', siteUrl: 'https://www.pexels.com' },
    download: x.src.original,
  }));
  const lastPage = Math.max(1, Math.min(Math.ceil((data.total_results || 0) / 40), 500));
  return { items, page: o.page, lastPage, total: data.total_results || items.length, seed: null };
}

export const photoSearch = { unsplash, pexels };
