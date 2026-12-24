import { search } from '../lib/search.js';

// Vercel function: GET /api/search?source=&q=&quality=&device=&sort=&cats=&page=&seed=
export default async function handler(req, res) {
  const params = new URL(req.url, 'http://x').searchParams;
  try {
    const result = await search(params);
    // Let Vercel's CDN keep answers for 10 minutes (not a fresh random pick).
    const fresh = params.get('sort') === 'random' && !params.get('seed');
    res.setHeader('Cache-Control', fresh ? 'no-store' : 'public, s-maxage=600, stale-while-revalidate=3600');
    res.status(200).json(result);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(e.status || 500).json({ error: e.message });
  }
}
