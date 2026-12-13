import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isRegionId } from '../src/core/regions.js';
import { forRegion, loadAlerts } from '../src/server/alerts.js';

export default async function alerts(req: VercelRequest, res: VercelResponse): Promise<void> {
  const region = req.query.region;
  if (!isRegionId(region)) {
    res.status(400).json({ error: 'bad_request' });
    return;
  }
  try {
    const items = forRegion(await loadAlerts(), region);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ alerts: items, source: 'NDMA SACHET', fetchedAt: Date.now() });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'feed_unavailable' });
  }
}
