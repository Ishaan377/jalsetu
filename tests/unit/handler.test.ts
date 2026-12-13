import { describe, expect, test, vi } from 'vitest';
import { handleAnalyze } from '../../src/server/handler.js';
import { createRateLimiter } from '../../src/server/rateLimit.js';
import { modelOutput } from './fixtures.js';

const okExtract = async () => JSON.stringify(modelOutput());
const deps = (extract: (r: unknown) => Promise<string> = okExtract, limit = 100) => ({
  extract,
  limiter: createRateLimiter(limit, 60_000),
});
const req = (
  body: unknown,
  extra: Partial<{ method: string; ip: string; size: number; origin: string; host: string }> = {},
) => ({
  method: 'POST',
  ip: '1.2.3.4',
  size: JSON.stringify(body ?? null).length,
  origin: undefined as string | undefined,
  host: 'jalsetu.vercel.app',
  body,
  ...extra,
});
const valid = { text: 'Children are stuck near the school', lang: 'en', reporterMode: 'on_site' };
const b64 = (bytes: number) => 'A'.repeat(Math.ceil(bytes / 3) * 4);

describe('handleAnalyze', () => {
  test('returns a validated record', async () => {
    const res = await handleAnalyze(req(valid), deps());
    expect(res.status).toBe(200);
    expect('record' in res.body && res.body.record.hazards).toEqual(['flood']);
  });

  test('rejects methods other than POST', async () => {
    expect((await handleAnalyze(req(valid, { method: 'GET' }), deps())).status).toBe(405);
  });

  test('rejects cross-origin requests', async () => {
    const res = await handleAnalyze(req(valid, { origin: 'https://evil.example' }), deps());
    expect(res.status).toBe(403);
  });

  test('accepts same-origin requests', async () => {
    const res = await handleAnalyze(req(valid, { origin: 'https://jalsetu.vercel.app' }), deps());
    expect(res.status).toBe(200);
  });

  test.each([
    ['extra keys', { ...valid, admin: true }],
    ['text over 2000 chars', { ...valid, text: 'x'.repeat(2001) }],
    ['bad language', { ...valid, lang: 'fr' }],
    ['nothing to analyse', { ...valid, text: '   ' }],
    ['not an object', 'hello'],
  ])('400 for %s', async (_n, body) => {
    const res = await handleAnalyze(req(body), deps());
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'bad_request' });
  });

  test('413 for a body over 4 MB', async () => {
    expect((await handleAnalyze(req(valid, { size: 4 * 1024 * 1024 + 1 }), deps())).status).toBe(
      413,
    );
  });

  test('413 for an image over 3 MB or audio over 2 MB', async () => {
    const big = await handleAnalyze(
      req({ ...valid, image: { mime: 'image/jpeg', base64: b64(3 * 1024 * 1024 + 10) } }),
      deps(),
    );
    expect(big.status).toBe(413);
    const longAudio = await handleAnalyze(
      req({ ...valid, audio: { mime: 'audio/webm', base64: b64(2 * 1024 * 1024 + 10) } }),
      deps(),
    );
    expect(longAudio.status).toBe(413);
  });

  test('415 for unsupported media types', async () => {
    expect(
      (
        await handleAnalyze(
          req({ ...valid, image: { mime: 'image/gif', base64: b64(10) } }),
          deps(),
        )
      ).status,
    ).toBe(415);
    expect(
      (
        await handleAnalyze(
          req({ ...valid, audio: { mime: 'video/mp4', base64: b64(10) } }),
          deps(),
        )
      ).status,
    ).toBe(415);
  });

  test('accepts audio with a codecs parameter and an image without text', async () => {
    const res = await handleAnalyze(
      req({
        text: '',
        lang: 'hi',
        reporterMode: 'remote',
        audio: { mime: 'audio/webm;codecs=opus', base64: b64(100) },
      }),
      deps(),
    );
    expect(res.status).toBe(200);
  });

  test('429 after the rate limit', async () => {
    const d = deps(okExtract, 2);
    await handleAnalyze(req(valid), d);
    await handleAnalyze(req(valid), d);
    const res = await handleAnalyze(req(valid), d);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: 'rate_limited' });
  });

  test('503 when Gemini quota is exhausted', async () => {
    const res = await handleAnalyze(
      req(valid),
      deps(async () => Promise.reject(Object.assign(new Error('quota'), { status: 429 }))),
    );
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'ai_busy' });
  });

  test('504 when Gemini times out', async () => {
    const err = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const res = await handleAnalyze(
      req(valid),
      deps(async () => Promise.reject(err)),
    );
    expect(res.status).toBe(504);
  });

  test('502 when Gemini returns something that is not a valid record', async () => {
    expect(
      (
        await handleAnalyze(
          req(valid),
          deps(async () => 'not json'),
        )
      ).status,
    ).toBe(502);
    expect(
      (
        await handleAnalyze(
          req(valid),
          deps(async () => JSON.stringify({ hazards: ['flood'] })),
        )
      ).status,
    ).toBe(502);
  });

  test('500 with a generic body for unexpected errors; never leaks details', async () => {
    const res = await handleAnalyze(
      req(valid),
      deps(async () => Promise.reject(new Error('key AIzaSECRET failed'))),
    );
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('AIza');
    expect(res.body).toEqual({ error: 'server_error' });
  });

  test('the returned record is sanitised', async () => {
    const raw = { ...modelOutput(), summary: 'Call 9876543210' };
    const res = await handleAnalyze(
      req(valid),
      deps(async () => JSON.stringify(raw)),
    );
    expect('record' in res.body && res.body.record.summary).toBe('Call [removed]');
  });

  test('passes the validated request to Gemini', async () => {
    const spy = vi.fn(okExtract);
    await handleAnalyze(req(valid), deps(spy));
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ text: valid.text, lang: 'en', reporterMode: 'on_site' }),
    );
  });
});

describe('createRateLimiter', () => {
  test('allows up to the limit per window per key, then resets', () => {
    let now = 0;
    const l = createRateLimiter(2, 1000, () => now);
    expect([l.take('a'), l.take('a'), l.take('a'), l.take('b')]).toEqual([true, true, false, true]);
    now = 1001;
    expect(l.take('a')).toBe(true);
  });
});
