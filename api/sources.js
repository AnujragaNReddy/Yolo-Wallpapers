import { sources } from '../lib/search.js';

// Vercel function: GET /api/sources -> which sources have keys set up
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=300');
  res.status(200).json({ sources: sources() });
}
