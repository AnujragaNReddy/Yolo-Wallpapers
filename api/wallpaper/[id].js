import { wallpaper } from '../../lib/wallhaven.js';

// Vercel function: GET /api/wallpaper/<id>
export default async function handler(req, res) {
  try {
    const w = await wallpaper(String(req.query.id || ''));
    if (!w) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Cache-Control', 'public, s-maxage=86400');
    res.status(200).json(w);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
