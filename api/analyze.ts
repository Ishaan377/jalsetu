import type { VercelRequest, VercelResponse } from '@vercel/node';
import { geminiExtract } from '../src/server/gemini.js';
import { handleAnalyze } from '../src/server/handler.js';
import { createRateLimiter } from '../src/server/rateLimit.js';
import { signTitle, titleSecret } from '../src/server/mapToken.js';

const limiter = createRateLimiter(10, 60_000);

export default async function analyze(req: VercelRequest, res: VercelResponse): Promise<void> {
  const started = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  res.setHeader('Cache-Control', 'no-store');

  if (!apiKey || !model) {
    res.status(500).json({ error: 'server_error' });
    console.info(JSON.stringify({ status: 500, reason: 'missing_config' }));
    return;
  }

  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')[0]
    ?.trim();
  const result = await handleAnalyze(
    {
      method: req.method ?? 'GET',
      ip: forwarded || req.socket?.remoteAddress || 'unknown',
      size: Number(req.headers['content-length'] ?? 0),
      origin: req.headers.origin,
      host: req.headers['x-forwarded-host']?.toString() ?? req.headers.host,
      body: req.body,
    },
    {
      extract: (r) =>
        geminiExtract(r, { apiKey, model, fallbackModel: process.env.GEMINI_FALLBACK_MODEL }),
      limiter,
      signTitle: (t) => signTitle(titleSecret(process.env), t),
    },
  );

  // Logs carry only status and timing — never report content.
  console.info(JSON.stringify({ status: result.status, ms: Date.now() - started }));
  res.status(result.status).json(result.body);
}
