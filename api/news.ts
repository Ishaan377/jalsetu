import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isRegionId } from '../src/core/regions.js';
import { loadNews } from '../src/server/news.js';

export default async function news(req: VercelRequest, res: VercelResponse) {
  const region = req.query.region;
  if (!isRegionId(region)) return res.status(400).json({ error: 'bad_request' });
  try {
    const items = await loadNews(region);
    res.setHeader('Cache-Control', 'public, s-maxage=1800');
    return res.status(200).json({ news: items });
  } catch {
    return res.status(502).json({ error: 'feed_unavailable' });
  }
}
