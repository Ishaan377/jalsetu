/**
 * "My reports": every report made on this device, kept in localStorage, sent to the shared
 * live map when the server has it switched on, with its verification status kept up to date.
 */
import type { ReportKind, Status } from '../core/area.js';
import type { PublicReport } from '../core/live.js';
import { regionAt } from '../core/regions.js';
import type { RegionId } from '../core/regions.js';

export type SendState = 'sending' | 'sent' | 'local' | 'failed';

export interface MyReport {
  id: string;
  remoteId?: string;
  lat: number;
  lng: number;
  kind: ReportKind;
  severity: 1 | 2 | 3;
  text: string;
  at: number;
  region: RegionId | null;
  state: SendState;
  status?: Status;
  /** Gemini-checked pin title and its server stamp, or a fixed one-tap answer. */
  title?: { en: string; hi: string };
  token?: string;
  preset?: 'water' | 'help';
  /** Photo preview for this visit only; photos are not uploaded or stored. */
  photo?: string;
}

const KEY = 'jalsetu.myReports.v1';
const DEVICE = 'jalsetu.device.v1';

function read(): MyReport[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v)
      ? (v as MyReport[]).map((r) => (r.state === 'sending' ? { ...r, state: 'failed' } : r))
      : [];
  } catch {
    return [];
  }
}

function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

let items: MyReport[] = read();
const listeners = new Set<() => void>();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.map((r) => ({ ...r, photo: undefined }))));
  } catch {
    /* storage full or blocked: the list still works for this visit */
  }
  for (const l of listeners) l();
}

export const myReports = {
  list: () => items,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Adds a report and tries to send it. Resolves with the stored entry. */
  async add(r: Omit<MyReport, 'id' | 'region' | 'state' | 'at'> & { at?: number }) {
    const entry: MyReport = {
      ...r,
      id: `mine-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      at: r.at ?? Date.now(),
      region: regionAt(r.lat, r.lng),
      state: 'sending',
    };
    items = [entry, ...items].slice(0, 100);
    save();
    await this.send(entry.id);
    return items.find((x) => x.id === entry.id);
  },
  async send(id: string) {
    const r = items.find((x) => x.id === id);
    if (!r) return;
    if (!r.region) return this.patch(id, { state: 'local' });
    this.patch(id, { state: 'sending' });
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: r.lat,
          lng: r.lng,
          kind: r.kind,
          severity: r.severity,
          ...(r.title && r.token ? { title: r.title, token: r.token } : {}),
          ...(r.preset ? { preset: r.preset } : {}),
          device: deviceId(),
        }),
      });
      if (res.status === 201) {
        const { report } = (await res.json()) as { report: PublicReport };
        this.patch(id, { state: 'sent', remoteId: report.id, status: report.status });
      } else if (res.status === 503 || res.status === 404 || res.status === 422) {
        this.patch(id, { state: 'local' });
      } else {
        this.patch(id, { state: 'failed' });
      }
    } catch {
      this.patch(id, { state: 'failed' });
    }
  },
  patch(id: string, p: Partial<MyReport>) {
    items = items.map((x) => (x.id === id ? { ...x, ...p } : x));
    save();
  },
  /** Copies the server's latest verification status onto my sent reports. */
  sync(live: PublicReport[]) {
    let changed = false;
    const byId = new Map(live.map((r) => [r.id, r.status]));
    items = items.map((x) => {
      const s = x.remoteId ? byId.get(x.remoteId) : undefined;
      if (s && s !== x.status) {
        changed = true;
        return { ...x, status: s };
      }
      return x;
    });
    if (changed) save();
  },
  clear() {
    items = [];
    save();
  },
};
