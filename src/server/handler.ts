import { parseRecord } from '../core/schema.js';
import {
  AUDIO_MIMES,
  AnalyzeRequestSchema,
  IMAGE_MIMES,
  LIMITS,
  base64Bytes,
  baseMime,
} from '../core/request.js';
import type { AnalyzeRequest, ErrorCode } from '../core/request.js';
import type { IncidentRecord } from '../core/types.js';
import type { RateLimiter } from './rateLimit.js';

export interface AnalyzeHttpRequest {
  method: string;
  ip: string;
  /** Request body size in bytes (content-length). */
  size: number;
  origin: string | undefined;
  host: string | undefined;
  body: unknown;
}

export interface AnalyzeDeps {
  /** Calls the model and returns its raw text output. */
  extract: (r: AnalyzeRequest) => Promise<string>;
  limiter: RateLimiter;
  /** Stamps a genuine report's pin title so the shared map accepts it. */
  signTitle?: (title: { en: string; hi: string }) => string;
}

export type AnalyzeResponse = {
  status: number;
  body: { record: IncidentRecord; mapToken?: string } | { error: ErrorCode };
};

const fail = (status: number, error: ErrorCode): AnalyzeResponse => ({ status, body: { error } });

/** Normalise media MIME types and reject unsupported ones before schema validation. */
function checkMedia(body: Record<string, unknown>): ErrorCode | null {
  const image = body.image as { mime?: unknown; base64?: unknown } | undefined;
  const audio = body.audio as { mime?: unknown; base64?: unknown } | undefined;
  if (image && typeof image === 'object') {
    const mime = baseMime(String(image.mime ?? ''));
    if (!(IMAGE_MIMES as readonly string[]).includes(mime)) return 'unsupported_media';
    image.mime = mime;
    if (typeof image.base64 === 'string' && base64Bytes(image.base64) > LIMITS.imageBytes) {
      return 'too_large';
    }
  }
  if (audio && typeof audio === 'object') {
    const mime = baseMime(String(audio.mime ?? ''));
    if (!(AUDIO_MIMES as readonly string[]).includes(mime)) return 'unsupported_media';
    audio.mime = mime;
    if (typeof audio.base64 === 'string' && base64Bytes(audio.base64) > LIMITS.audioBytes) {
      return 'too_large';
    }
  }
  return null;
}

function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Transport-level checks that need no parsing: method, origin and size. */
function rejectTransport(req: AnalyzeHttpRequest): AnalyzeResponse | null {
  if (req.method !== 'POST') return fail(405, 'bad_request');
  if (!sameOrigin(req.origin, req.host)) return fail(403, 'forbidden');
  if (req.size > LIMITS.bodyBytes) return fail(413, 'too_large');
  if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) {
    return fail(400, 'bad_request');
  }
  return null;
}

/** Map a failed Gemini call to the error the client can act on. */
function modelFailure(err: unknown): AnalyzeResponse {
  const e = err as { status?: number; name?: string };
  if (e.status === 429 || e.status === 503) return fail(503, 'ai_busy');
  if (e.name === 'AbortError' || e.name === 'TimeoutError') return fail(504, 'ai_timeout');
  return fail(500, 'server_error');
}

/** Parse and validate the model's JSON text; the token is issued only for genuine, titled reports. */
function acceptModelOutput(raw: string, signTitle: AnalyzeDeps['signTitle']): AnalyzeResponse {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail(502, 'ai_bad_output');
  }
  const result = parseRecord(json);
  if (!result.ok) return fail(502, 'ai_bad_output');
  const r = result.record;
  const mapToken =
    signTitle && r.is_genuine && r.map_title.en && r.map_title.hi
      ? signTitle(r.map_title)
      : undefined;
  return { status: 200, body: mapToken ? { record: r, mapToken } : { record: r } };
}

/** Validate → rate-limit → Gemini → validate model output. Pure apart from `deps`. */
export async function handleAnalyze(
  req: AnalyzeHttpRequest,
  deps: AnalyzeDeps,
): Promise<AnalyzeResponse> {
  const rejected = rejectTransport(req);
  if (rejected) return rejected;

  const body = structuredClone(req.body) as Record<string, unknown>;
  const mediaError = checkMedia(body);
  if (mediaError === 'unsupported_media') return fail(415, mediaError);
  if (mediaError === 'too_large') return fail(413, mediaError);

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, 'bad_request');
  if (!deps.limiter.take(req.ip)) return fail(429, 'rate_limited');

  let raw: string;
  try {
    raw = await deps.extract(parsed.data);
  } catch (err) {
    return modelFailure(err);
  }
  return acceptModelOutput(raw, deps.signTitle);
}
