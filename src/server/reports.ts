/** /api/reports: GET the shared live reports for a region, POST a new one. */
import type { TitleCheck } from '../core/live.js';
import { createClient } from '@redis/client';
import { createHash, randomUUID } from 'node:crypto';
import { LIVE_WINDOW_MS, MAX_STORED, parseSubmit, publicList } from '../core/live.js';
import type { PublicReport, StoredReport } from '../core/live.js';
import { isRegionId } from '../core/regions.js';
import type { RateLimiter } from './rateLimit.js';

export interface ReportStore {
  list(): Promise<StoredReport[]>;
  add(r: StoredReport): Promise<void>;
}

export interface ReportsRequest {
  method: string;
  ip: string;
  query: Record<string, unknown>;
  body: unknown;
  origin: string | undefined;
  host: string | undefined;
}

export type ReportsResponse = {
  status: number;
  body:
    | { reports: PublicReport[]; waiting: number }
    | { report: PublicReport }
    | {
        error:
          | 'bad_request'
          | 'outside_area'
          | 'rate_limited'
          | 'not_configured'
          | 'forbidden'
          | 'server_error';
      };
};

export interface ReportsDeps {
  store: ReportStore | null;
  limiter: RateLimiter;
  now?: () => number;
  salt?: string;
  /** Verifies a pin title stamped by the analyze function. */
  checkTitle?: TitleCheck;
}

function sameOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function handleReports(
  req: ReportsRequest,
  deps: ReportsDeps,
): Promise<ReportsResponse> {
  const now = deps.now ?? Date.now;
  if (!deps.store) return { status: 503, body: { error: 'not_configured' } };
  try {
    if (req.method === 'GET') {
      const region = req.query.region;
      if (!isRegionId(region)) return { status: 400, body: { error: 'bad_request' } };
      const all = publicList(await deps.store.list(), region, now());
      const reports = all.filter((item) => item.status === 'verified');
      return { status: 200, body: { reports, waiting: all.length - reports.length } };
    }
    if (req.method !== 'POST') return { status: 405, body: { error: 'bad_request' } };
    if (!sameOrigin(req.origin, req.host)) return { status: 403, body: { error: 'forbidden' } };
    const parsed = parseSubmit(req.body, deps.checkTitle);
    if ('error' in parsed) {
      return { status: parsed.error === 'outside_area' ? 422 : 400, body: { error: parsed.error } };
    }
    const by = createHash('sha256')
      .update(`${deps.salt ?? 'jalsetu'}:${parsed.ok.device}`)
      .digest('hex')
      .slice(0, 16);
    if (!deps.limiter.take(`ip:${req.ip}`) || !deps.limiter.take(`by:${by}`)) {
      return { status: 429, body: { error: 'rate_limited' } };
    }
    const { lat, lng, kind, severity, title } = parsed.ok;
    const stored: StoredReport = {
      lat: Math.round(lat * 1e4) / 1e4,
      lng: Math.round(lng * 1e4) / 1e4,
      kind,
      severity,
      title,
      id: randomUUID(),
      region: parsed.region,
      at: now(),
      by,
    };
    await deps.store.add(stored);
    const list = publicList(
      [stored, ...(await deps.store.list()).filter((r) => r.id !== stored.id)],
      parsed.region,
      now(),
    );
    return { status: 201, body: { report: list.find((r) => r.id === stored.id)! } };
  } catch {
    return { status: 500, body: { error: 'server_error' } };
  }
}

/** In-memory store for the dev server and tests. */
export function memoryStore(): ReportStore {
  let items: StoredReport[] = [];
  return {
    async list() {
      return items;
    },
    async add(r) {
      items = [r, ...items].slice(0, MAX_STORED);
    },
  };
}

/** Upstash Redis over its REST API (what Vercel's Redis/KV integration sets up). */
export function upstashStore(url: string, token: string, key = 'jalsetu:reports'): ReportStore {
  const call = async (cmd: (string | number)[]) => {
    const res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
    });
    if (!res.ok) throw new Error(`store ${res.status}`);
    return ((await res.json()) as { result: unknown }).result;
  };
  return {
    async list() {
      const raw = (await call(['LRANGE', key, 0, MAX_STORED - 1])) as string[];
      return raw.flatMap((s) => {
        try {
          return [JSON.parse(s) as StoredReport];
        } catch {
          return [];
        }
      });
    },
    async add(r) {
      await call(['LPUSH', key, JSON.stringify(r)]);
      await call(['LTRIM', key, 0, MAX_STORED - 1]);
      await call(['EXPIRE', key, LIVE_WINDOW_MS / 1000]);
    },
  };
}

/** Vercel's Redis integration supplies a native connection URL. Share one connection per instance. */
export function redisStore(url: string, key = 'jalsetu:reports:v4'): ReportStore {
  const client = createClient({
    url,
    socket: { connectTimeout: 3500, reconnectStrategy: false },
    disableOfflineQueue: true,
    commandOptions: { timeout: 3000 },
  });
  client.on('error', () => console.warn('Reports storage connection interrupted'));
  let connecting: Promise<unknown> | undefined;
  async function ready() {
    if (client.isReady) return;
    connecting ??= client.connect().finally(() => {
      connecting = undefined;
    });
    await connecting;
  }
  return {
    async list() {
      await ready();
      const rows = await client.zRange(key, 0, MAX_STORED - 1, { REV: true });
      return rows.map((row) => JSON.parse(row) as StoredReport);
    },
    async add(report) {
      await ready();
      await client
        .multi()
        .zAdd(key, { score: report.at, value: JSON.stringify(report) })
        .zRemRangeByScore(key, 0, report.at - LIVE_WINDOW_MS - 1)
        .zRemRangeByRank(key, 0, -MAX_STORED - 1)
        .expire(key, LIVE_WINDOW_MS / 1000)
        .exec();
    },
  };
}

/** The store this deployment uses, or null when no database is set up. */
export function storeFromEnv(env: Record<string, string | undefined>): ReportStore | null {
  if (env.REDIS_URL) return redisStore(env.REDIS_URL);
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? upstashStore(url, token) : null;
}
