import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Bi } from '../core/types.js';

/**
 * Stamps a Gemini-checked pin title so the shared map can tell it apart from text typed straight
 * at the API. Only titles that passed the genuineness check are ever stamped.
 */
export function signTitle(secret: string, title: Bi): string {
  return createHmac('sha256', secret)
    .update(JSON.stringify([title.en, title.hi]))
    .digest('base64url');
}

export function verifyTitle(secret: string, title: Bi, token: string): boolean {
  const want = Buffer.from(signTitle(secret, title));
  const got = Buffer.from(String(token));
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The signing secret: a dedicated env var, else one derived from the Gemini key (server only). */
export function titleSecret(env: Record<string, string | undefined>): string {
  return (
    env.MAP_SIGNING_SECRET ||
    createHmac('sha256', 'jalsetu-map-title')
      .update(env.GEMINI_API_KEY ?? 'dev')
      .digest('hex')
  );
}
