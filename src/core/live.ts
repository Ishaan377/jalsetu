/**
 * Shared live reports: what a phone sends, what the server keeps and what the map is given.
 * Pure TypeScript so the same rules run on the server, in the dev server and in tests.
 */
import { statusOf } from './area.js';
import type { MapReport, ReportKind, Status } from './area.js';
import { regionAt } from './regions.js';
import type { RegionId } from './regions.js';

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
export const MAX_TEXT = 280;
export const MAX_STORED = 500;

export interface LiveSubmit {
  lat: number;
  lng: number;
  kind: ReportKind;
  severity: 1 | 2 | 3;
  text: string;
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
  text: string;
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
  text: string;
  at: number;
  status: Status;
}

export type SubmitError = 'bad_request' | 'outside_area';

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Checks a submitted report. Returns the clean value or the reason it is refused. */
export function parseSubmit(
  body: unknown,
): { ok: LiveSubmit; region: RegionId } | { error: SubmitError } {
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    return { error: 'bad_request' };
  const b = body as Record<string, unknown>;
  if (!finite(b.lat) || !finite(b.lng) || Math.abs(b.lat) > 90 || Math.abs(b.lng) > 180)
    return { error: 'bad_request' };
  if (!KINDS.includes(b.kind as ReportKind)) return { error: 'bad_request' };
  if (b.severity !== 1 && b.severity !== 2 && b.severity !== 3) return { error: 'bad_request' };
  if (typeof b.device !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(b.device))
    return { error: 'bad_request' };
  const text =
    typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '';
  const region = regionAt(b.lat, b.lng);
  if (!region) return { error: 'outside_area' };
  return {
    ok: {
      lat: b.lat,
      lng: b.lng,
      kind: b.kind as ReportKind,
      severity: b.severity,
      text,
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
    text: { en: r.text, hi: r.text },
    at: r.at,
    origin: 'resident',
    by: r.by,
  };
}

/** Recent reports for one region, each with its verification status, ready to send. */
export function publicList(all: StoredReport[], region: RegionId, now: number): PublicReport[] {
  const recent = all.filter((r) => r.region === region && now - r.at <= LIVE_WINDOW_MS);
  const maps = recent.map(asMapReport);
  return recent.map((r, i) => ({
    id: r.id,
    lat: Math.round(r.lat * 1e4) / 1e4,
    lng: Math.round(r.lng * 1e4) / 1e4,
    kind: r.kind,
    severity: r.severity,
    text: r.text,
    at: r.at,
    status: statusOf(maps[i]!, maps),
  }));
}
