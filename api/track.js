import { trackUnsplash } from '../lib/search.js';

// Vercel function: POST /api/track {url} -> report an Unsplash download
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    res.status(200).json(await trackUnsplash(String(body.url || '')));
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
