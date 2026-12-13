import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRateLimiter } from '../src/server/rateLimit.js';
import { handleReports, storeFromEnv } from '../src/server/reports.js';
import { titleSecret, verifyTitle } from '../src/server/mapToken.js';

const limiter = createRateLimiter(6, 10 * 60_000);
const store = storeFromEnv(process.env);

export default async function reports(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')[0]
    ?.trim();
  const result = await handleReports(
    {
      method: req.method ?? 'GET',
      ip: forwarded || req.socket?.remoteAddress || 'unknown',
      query: req.query as Record<string, unknown>,
      body: req.body,
      origin: req.headers.origin,
      host: req.headers['x-forwarded-host']?.toString() ?? req.headers.host,
    },
    {
      store,
      limiter,
      salt: process.env.REPORT_SALT,
      checkTitle: (t, token) => verifyTitle(titleSecret(process.env), t, token),
    },
  );
  console.info(JSON.stringify({ route: 'reports', method: req.method, status: result.status }));
  res.status(result.status).json(result.body);
}
