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

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const validCoords = (
  b: Record<string, unknown>,
): b is Record<string, unknown> & { lat: number; lng: number } =>
  finite(b.lat) && finite(b.lng) && Math.abs(b.lat) <= 90 && Math.abs(b.lng) <= 180;

const validDevice = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v);

const validSeverity = (v: unknown): v is 1 | 2 | 3 => v === 1 || v === 2 || v === 3;

/**
 * The only titles another person may see: a Gemini title carrying a valid stamp,
 * or one of the fixed preset titles. Free text is never kept.
 */
function acceptedTitle(b: Record<string, unknown>, checkTitle?: TitleCheck): Bi | null {
  const t = b.title as Partial<Bi> | undefined;
  const stamped =
    checkTitle &&
    t &&
    typeof t.en === 'string' &&
    typeof t.hi === 'string' &&
    t.en.length <= MAX_TITLE &&
    t.hi.length <= MAX_TITLE &&
    typeof b.token === 'string' &&
    checkTitle({ en: t.en, hi: t.hi }, b.token);
  if (stamped) return { en: t.en!.trim(), hi: t.hi!.trim() };
  if (b.preset === 'water' || b.preset === 'help') return PRESET_TITLES[b.preset]!;
  return null;
}

/** Checks a submitted report. Returns the clean value or the reason it is refused. */
export function parseSubmit(
  body: unknown,
  checkTitle?: TitleCheck,
): { ok: LiveSubmit; region: RegionId } | { error: SubmitError } {
  if (!isRecord(body) || !validCoords(body)) return { error: 'bad_request' };
  const { lat, lng, kind, severity, device } = body;
  if (!KINDS.includes(kind as ReportKind) || !validSeverity(severity) || !validDevice(device)) {
    return { error: 'bad_request' };
  }
  const title = acceptedTitle(body, checkTitle);
  const region = regionAt(lat, lng);
  if (!region) return { error: 'outside_area' };
  return { ok: { lat, lng, kind: kind as ReportKind, severity, title, device }, region };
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
