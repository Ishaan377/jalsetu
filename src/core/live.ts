/**
 * Shared live reports: what a phone sends, what the server keeps and what the map is given.
 * Pure TypeScript so the same rules run on the server, in the dev server and in tests.
 */
import { confirmation } from './area.js';
import type { MapReport, ReportKind, Status } from './area.js';
import { regionAt } from './regions.js';
import type { RegionId } from './regions.js';
import type { Bi } from './types.js';

export const KINDS: ReportKind[] = [
  'flood',
  'waterlogging',
  'road_blocked',
  'power',
  'rescue',
  'other',
];
/** Reports older than this leave the shared map. */
export const LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;
export const MAX_TITLE = 60;

/** Fixed titles for the one-tap answers ("water is rising here", "I need help to leave"). */
export const PRESET_TITLES: Record<string, Bi> = {
  water: { en: 'Water is rising here', hi: 'यहाँ पानी बढ़ रहा है' },
  help: { en: 'People here need help to leave', hi: 'यहाँ लोगों को निकलने में मदद चाहिए' },
};

export type TitleCheck = (title: Bi, token: string) => boolean;
export const MAX_STORED = 500;

export interface LiveSubmit {
  lat: number;
  lng: number;
  kind: ReportKind;
  severity: 1 | 2 | 3;
  /** Short neutral title in both languages, only when Gemini checked it (or a fixed answer). */
  title: Bi | null;
  /** Random id kept on the phone; never shown to anyone. */
  device: string;
}

export interface StoredReport {
  id: string;
  region: RegionId;
  lat: number;
  lng: number;
  kind: ReportKind;
  severity: 1 | 2 | 3;
  title: Bi | null;
  at: number;
  /** One-way key derived from the device id. */
  by: string;
}

/** What the map gets: no sender key, coordinates rounded to about 10 m. */
export interface PublicReport {
  id: string;
  lat: number;
  lng: number;
  kind: ReportKind;
  severity: 1 | 2 | 3;
  title: Bi | null;
  at: number;
  status: Status;
  reporters: number;
}

export type SubmitError = 'bad_request' | 'outside_area';

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks a submitted report. Returns the clean value or the reason it is refused. */
export function parseSubmit(
  body: unknown,
  checkTitle?: TitleCheck,
): { ok: LiveSubmit; region: RegionId } | { error: SubmitError } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { error: 'bad_request' };
  }
  const b = body as Record<string, unknown>;
  if (!finite(b.lat) || !finite(b.lng) || Math.abs(b.lat) > 90 || Math.abs(b.lng) > 180) {
    return { error: 'bad_request' };
  }
  if (!KINDS.includes(b.kind as ReportKind)) return { error: 'bad_request' };
  if (b.severity !== 1 && b.severity !== 2 && b.severity !== 3) return { error: 'bad_request' };
  if (typeof b.device !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(b.device)) {
    return { error: 'bad_request' };
  }
  // Free text is never kept: only a stamped Gemini title or a fixed answer reaches other people.
  let title: Bi | null = null;
  const t = b.title as Partial<Bi> | undefined;
  if (
    checkTitle &&
    t &&
    typeof t.en === 'string' &&
    typeof t.hi === 'string' &&
    t.en.length <= MAX_TITLE &&
    t.hi.length <= MAX_TITLE &&
    typeof b.token === 'string' &&
    checkTitle({ en: t.en, hi: t.hi }, b.token)
  ) {
    title = { en: t.en.trim(), hi: t.hi.trim() };
  } else if (b.preset === 'water' || b.preset === 'help') title = PRESET_TITLES[b.preset]!;
  const region = regionAt(b.lat, b.lng);
  if (!region) return { error: 'outside_area' };
  return {
    ok: {
      lat: b.lat,
      lng: b.lng,
      kind: b.kind as ReportKind,
      severity: b.severity,
      title,
      device: b.device,
    },
    region,
  };
}

export function asMapReport(r: StoredReport): MapReport {
  return {
    id: r.id,
    lat: r.lat,
    lng: r.lng,
    kind: r.kind,
    severity: r.severity,
    text: r.title ?? { en: '', hi: '' },
    at: r.at,
    origin: 'resident',
    by: r.by,
  };
}

/** Recent reports for one region, each with its verification status, ready to send. */
export function publicList(all: StoredReport[], region: RegionId, now: number): PublicReport[] {
  const recent = all.filter(
    (r) => (region === 'india' || r.region === region) && now - r.at <= LIVE_WINDOW_MS,
  );
  const maps = recent.map(asMapReport);
  return recent.map((r, i) => ({
    id: r.id,
    lat: Math.round(r.lat * 1e4) / 1e4,
    lng: Math.round(r.lng * 1e4) / 1e4,
    kind: r.kind,
    severity: r.severity,
    title: r.title,
    at: r.at,
    ...confirmation(maps[i]!, maps),
  }));
}
