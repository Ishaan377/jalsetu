import { z } from 'zod';
import {
  ACCESS,
  FLAG_NAMES,
  HAZARD_TYPES,
  INPUT_LANGUAGES,
  MISSING_KEYS,
  MODEL_SOURCES,
  TRI,
  VULNERABLE,
} from './types.js';
import type { Flag, FlagName, IncidentRecord, Lang } from './types.js';

const shortText = z.string().max(200);
const nullableText = shortText.nullable();
const tri = z.enum(TRI);
const modelSource = z.enum(MODEL_SOURCES).nullable();
const textList = z.array(shortText).max(10);

const flagSchema = z.object({ value: tri, source: modelSource, evidence: nullableText }).strict();

const flagsSchema = z
  .object(
    Object.fromEntries(FLAG_NAMES.map((f) => [f, flagSchema])) as Record<
      FlagName,
      typeof flagSchema
    >,
  )
  .strict();

/**
 * The record exactly as Gemini must return it. Transform-free so it can be
 * exported as a JSON Schema for the model request.
 */
export const ModelRecordSchema = z
  .object({
    hazards: z.array(z.enum(HAZARD_TYPES)).max(3),
    summary: z.string().max(300),
    reporter_relation: z.enum(['on_site', 'remote', 'unknown']),
    location: z
      .object({
        text: nullableText,
        locality_or_block: nullableText,
        landmark: nullableText,
        in_patna_district: tri,
        source: modelSource,
      })
      .strict(),
    time_text: nullableText,
    people: z
      .object({
        count_text: nullableText,
        vulnerable: z.array(z.enum(VULNERABLE)).max(5),
        source: modelSource,
      })
      .strict(),
    flags: flagsSchema,
    access: z.enum(ACCESS),
    image_observations: textList,
    forwarded_claims: textList,
    already_contacted_authorities: tri,
    missing: z.array(z.enum(MISSING_KEYS)).max(7),
    input_language: z.enum(INPUT_LANGUAGES),
    original_quote: z.string().max(2000),
    map_title: z.object({ en: z.string().max(60), hi: z.string().max(60) }).strict(),
    is_genuine: z.boolean(),
    not_genuine_reason: z.string().max(200).nullable(),
  })
  .strict();

/** JSON Schema sent to Gemini as the response schema. */
export const incidentJsonSchema = z.toJSONSchema(ModelRecordSchema, { target: 'draft-7' }) as {
  type: string;
  required: string[];
  properties: Record<string, unknown>;
};

// Phone-like runs: 6+ digits, allowing spaces, dashes, dots, brackets and a leading +.
const PHONE_RE = /\+?\d[\d\s().-]{4,}\d/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Remove phone numbers and URLs from model-written text. Short numbers (counts, times, 112) stay. */
export function sanitiseText(s: string): string {
  return s
    .replace(URL_RE, '[removed]')
    .replace(PHONE_RE, (m) => (m.replace(/\D/g, '').length >= 6 ? '[removed]' : m));
}

const clean = (s: string | null): string | null => (s === null ? null : sanitiseText(s));

/**
 * Normalise one model flag: a stated value needs a source, and a "no" without any supporting
 * evidence is treated as not mentioned ("unknown") — absence of a mention never rules a danger out.
 */
function normaliseFlag(f: Flag): Flag {
  const evidence = clean(f.evidence);
  if (f.value === 'no' && !evidence?.trim()) {
    return { value: 'unknown', source: null, evidence: null };
  }
  const source = f.value !== 'unknown' && f.source === null ? 'reported' : f.source;
  return { value: f.value, source, evidence };
}

const LIMITS = {
  summary: 300,
  quote: 2000,
  text: 200,
  list: 10,
  hazards: 3,
  missing: 7,
  vulnerable: 5,
} as const;

const cut = (v: unknown, n: number): unknown =>
  typeof v === 'string' && v.length > n ? v.slice(0, n) : v;
const cutList = (v: unknown, n: number, item?: number): unknown =>
  Array.isArray(v) ? v.slice(0, n).map((x) => (item ? cut(x, item) : x)) : v;

/** Trim over-long model output to the schema's limits so a usable answer is not thrown away. */
function clampLengths(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const o = { ...(raw as Record<string, unknown>) };
  o.summary = cut(o.summary, LIMITS.summary);
  o.original_quote = cut(o.original_quote, LIMITS.quote);
  if (typeof o.map_title === 'object' && o.map_title !== null) {
    const mt = o.map_title as Record<string, unknown>;
    o.map_title = { en: cut(mt.en, 60), hi: cut(mt.hi, 60) };
  }
  o.not_genuine_reason = cut(o.not_genuine_reason, LIMITS.text);
  o.time_text = cut(o.time_text, LIMITS.text);
  o.hazards = cutList(o.hazards, LIMITS.hazards);
  o.missing = cutList(o.missing, LIMITS.missing);
  o.image_observations = cutList(o.image_observations, LIMITS.list, LIMITS.text);
  o.forwarded_claims = cutList(o.forwarded_claims, LIMITS.list, LIMITS.text);
  for (const key of ['location', 'people'] as const) {
    if (typeof o[key] === 'object' && o[key] !== null) {
      const inner = { ...(o[key] as Record<string, unknown>) };
      for (const k of ['text', 'locality_or_block', 'landmark', 'count_text']) {
        if (k in inner) inner[k] = cut(inner[k], LIMITS.text);
      }
      if ('vulnerable' in inner) inner.vulnerable = cutList(inner.vulnerable, LIMITS.vulnerable);
      o[key] = inner;
    }
  }
  if (typeof o.flags === 'object' && o.flags !== null) {
    o.flags = Object.fromEntries(
      Object.entries(o.flags as Record<string, unknown>).map(([k, f]) => [
        k,
        typeof f === 'object' && f !== null
          ? { ...(f as object), evidence: cut((f as { evidence?: unknown }).evidence, LIMITS.text) }
          : f,
      ]),
    );
  }
  return o;
}

export type ParseResult = { ok: true; record: IncidentRecord } | { ok: false; error: string };

/** Validate untrusted model output, then normalise and sanitise it. */
export function parseRecord(raw: unknown): ParseResult {
  const result = ModelRecordSchema.safeParse(clampLengths(raw));
  if (!result.success) {
    return { ok: false, error: result.error.issues[0]?.message ?? 'invalid record' };
  }
  const m = result.data;
  const hazards = [...new Set(m.hazards)];
  const flags = Object.fromEntries(FLAG_NAMES.map((f) => [f, normaliseFlag(m.flags[f])])) as Record<
    FlagName,
    Flag
  >;
  return {
    ok: true,
    record: {
      ...m,
      hazards: hazards.length > 0 ? hazards : ['unclear'],
      summary: sanitiseText(m.summary),
      map_title: {
        en: sanitiseText(m.map_title.en).trim().slice(0, 60),
        hi: sanitiseText(m.map_title.hi).trim().slice(0, 60),
      },
      not_genuine_reason: clean(m.not_genuine_reason),
      location: {
        ...m.location,
        text: clean(m.location.text),
        locality_or_block: clean(m.location.locality_or_block),
        landmark: clean(m.location.landmark),
      },
      time_text: clean(m.time_text),
      people: { ...m.people, count_text: clean(m.people.count_text) },
      flags,
      image_observations: m.image_observations.map(sanitiseText),
      forwarded_claims: m.forwarded_claims.map(sanitiseText),
    },
  };
}

/** A blank record for checklist mode: nothing known yet. */
export function emptyRecord(lang: Lang): IncidentRecord {
  const flags = Object.fromEntries(
    FLAG_NAMES.map((f) => [f, { value: 'unknown', source: null, evidence: null }]),
  ) as Record<FlagName, Flag>;
  return {
    hazards: ['unclear'],
    summary: '',
    reporter_relation: 'unknown',
    location: {
      text: null,
      locality_or_block: null,
      landmark: null,
      in_patna_district: 'unknown',
      source: null,
    },
    time_text: null,
    people: { count_text: null, vulnerable: [], source: null },
    flags,
    access: 'unknown',
    image_observations: [],
    forwarded_claims: [],
    already_contacted_authorities: 'unknown',
    missing: [],
    input_language: lang,
    original_quote: '',
    map_title: { en: '', hi: '' },
    is_genuine: true,
    not_genuine_reason: null,
  };
}
