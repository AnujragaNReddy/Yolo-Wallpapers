// One search for all sources: ?source=wallhaven|unsplash|pexels
import { search as wallhaven, wallpaper } from './wallhaven.js';
import { photoSearch, photoSources, trackUnsplash } from './photos.js';

export const sources = () => ['wallhaven', ...photoSources()];

export async function search(params) {
  const source = params.get('source') || 'wallhaven';
  if (source === 'wallhaven') return wallhaven(params);
  if (!photoSources().includes(source)) throw Object.assign(new Error(`${source} is not set up: it needs a free API key (see README).`), { status: 400 });
  return photoSearch[source](params);
}

export { wallpaper, trackUnsplash };
