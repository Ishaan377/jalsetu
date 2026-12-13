import { z } from 'zod';

/** Limits shared by the browser and the API function. */
export const LIMITS = {
  textChars: 2000,
  imageBytes: 3 * 1024 * 1024,
  audioBytes: 2 * 1024 * 1024,
  audioSeconds: 60,
  bodyBytes: 4 * 1024 * 1024,
  imageMaxSide: 1600,
} as const;

export const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AUDIO_MIMES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
  'audio/m4a',
] as const;

export type AudioMime = (typeof AUDIO_MIMES)[number];

const base64 = z
  .string()
  .regex(/^[A-Za-z0-9+/]*={0,2}$/)
  .max(Math.ceil(LIMITS.bodyBytes / 3) * 4);

export const AnalyzeRequestSchema = z
  .object({
    text: z.string().max(LIMITS.textChars),
    lang: z.enum(['en', 'hi']),
    reporterMode: z.enum(['on_site', 'remote', 'unknown']),
    image: z
      .object({ mime: z.enum(IMAGE_MIMES), base64 })
      .strict()
      .optional(),
    audio: z
      .object({ mime: z.enum(AUDIO_MIMES), base64 })
      .strict()
      .optional(),
  })
  .strict()
  .refine((r) => r.text.trim().length > 0 || r.image !== undefined || r.audio !== undefined, {
    message: 'nothing to analyse',
  });

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export type ErrorCode =
  | 'bad_request'
  | 'forbidden'
  | 'too_large'
  | 'unsupported_media'
  | 'rate_limited'
  | 'ai_busy'
  | 'ai_timeout'
  | 'ai_bad_output'
  | 'server_error';

/** Decoded size of a base64 string, in bytes. */
export function base64Bytes(b64: string): number {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** "audio/webm;codecs=opus" → "audio/webm". */
export function baseMime(mime: string): string {
  return mime.split(';')[0]!.trim().toLowerCase();
}
