/**
 * Shared-map logic for the "My area" tab. Pure TypeScript, no DOM: verification of reports,
 * danger zones, the area report for one place, and safe routes that spread people out.
 */
import type { Bi } from './types.js';

export type ReportKind = 'flood' | 'waterlogging' | 'road_blocked' | 'power' | 'rescue' | 'other';
/** Who the report came from. Official and news markers carry the source's name. */
export type Origin = 'resident' | 'official' | 'news';
export type Status = 'verified' | 'unconfirmed';

export interface MapReport {
  id: string;
  lat: number;
  lng: number;
  kind: ReportKind;
  text: Bi;
  /** Epoch milliseconds. */
  at: number;
  origin: Origin;
  /** 1 = minor, 2 = serious, 3 = people at risk. */
  severity: 1 | 2 | 3;
  sourceName?: string;
  link?: string;
  /** Number of different local senders in the matching two-hour window. */
  reporters?: number;
  photo?: string;
  /** Official notices can mark an area directly, in metres. */
  zoneM?: number;
  /** True for reports made on this device. */
  mine?: boolean;
  /** Anonymous sender key: several reports from one sender count once towards verification. */
  by?: string;
  /** Set when the server already decided the status (live reports). */
  status?: Status;
}

export interface SafeSpot {
  id: string;
  name: Bi;
  lat: number;
  lng: number;
  /** People it can take before the router starts sending others elsewhere. */
  capacity: number;
  note: Bi;
}

export interface Zone {
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
  severity: 1 | 2 | 3;
  reportIds: string[];
}

// ---------- geometry ----------

const R = 6371000;
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// ---------- verification ----------

export const VERIFY_COUNT = 3;
export const VERIFY_RADIUS_M = 500;
export const VERIFY_WINDOW_MS = 2 * 60 * 60 * 1000;

/** Flooding and waterlogging describe the same thing on the ground, so they confirm each other. */
function sameKind(a: ReportKind, b: ReportKind) {
  const water = (k: ReportKind) => k === 'flood' || k === 'waterlogging' || k === 'rescue';
  return a === b || (water(a) && water(b));
}

/**
 * A resident's report is verified when at least VERIFY_COUNT separate reports (its own included)
 * of the same kind of problem come from within VERIFY_RADIUS_M and VERIFY_WINDOW_MS, or when an
 * official notice of the same kind covers it. Official notices are verified by their source.
 * News items are shown as "from news", never as verified on their own.
 */
export function confirmation(
  r: MapReport,
  all: MapReport[],
): { status: Status; reporters: number } {
  if (r.origin === 'news') return { status: 'unconfirmed', reporters: 0 };
  if (r.origin === 'official') return { status: 'verified', reporters: 0 };
  if (r.status) return { status: r.status, reporters: r.reporters ?? 1 };
  const near = all.filter(
    (o) =>
      o.origin !== 'news' &&
      sameKind(o.kind, r.kind) &&
      Math.abs(o.at - r.at) <= VERIFY_WINDOW_MS &&
      distanceM(o, r) <= (o.origin === 'official' && o.zoneM ? o.zoneM : VERIFY_RADIUS_M),
  );
  // A report at noon cannot join 10:15 and 13:45 into one two-hour event.
  const rows = near.filter((o) => o.origin === 'resident').sort((a, b) => a.at - b.at);
  const sender = (o: MapReport) => o.by ?? `id:${o.id}`;
  const counts = new Map<string, number>();
  let start = 0,
    reporters = 0;
  for (const row of rows) {
    while (row.at - rows[start]!.at > VERIFY_WINDOW_MS) {
      const key = sender(rows[start++]!);
      const left = counts.get(key)! - 1;
      if (left) counts.set(key, left);
      else counts.delete(key);
    }
    const key = sender(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    reporters = Math.max(reporters, counts.size);
  }
  const verified = reporters >= VERIFY_COUNT || near.some((o) => o.origin === 'official');
  return { status: verified ? 'verified' : 'unconfirmed', reporters };
}

export function statusOf(r: MapReport, all: MapReport[]): Status {
  return confirmation(r, all).status;
}

// ---------- danger zones ----------

const ZONE_LINK_M = 800;
const ZONE_PAD_M = 300;
const ZONE_MIN_M = 400;

/** Groups verified water reports that are close together into circular danger zones. */
export function dangerZones(all: MapReport[]): Zone[] {
  const water = all.filter(
    (r) =>
      (r.kind === 'flood' || r.kind === 'waterlogging' || r.kind === 'rescue') &&
      statusOf(r, all) === 'verified',
  );
  const parent = water.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < water.length; i++) {
    for (let j = i + 1; j < water.length; j++) {
      const a = water[i]!,
        b = water[j]!;
      const link = Math.max(ZONE_LINK_M, a.zoneM ?? 0, b.zoneM ?? 0);
      if (distanceM(a, b) <= link) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, MapReport[]>();
  water.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r]));
  return [...groups.values()].map((g) => {
    const lat = g.reduce((s, r) => s + r.lat, 0) / g.length;
    const lng = g.reduce((s, r) => s + r.lng, 0) / g.length;
    const c = { lat, lng };
    const radiusM = Math.max(
      ZONE_MIN_M,
      ...g.map((r) => distanceM(c, r) + Math.max(ZONE_PAD_M, r.zoneM ?? 0)),
    );
    const severity = Math.max(...g.map((r) => r.severity)) as 1 | 2 | 3;
    return {
      id: g
        .map((r) => r.id)
        .sort()
        .join('+'),
      lat,
      lng,
      radiusM,
      severity,
      reportIds: g.map((r) => r.id),
    };
  });
}

// ---------- area report ----------

export type AreaLevel = 'danger' | 'watch' | 'clear';
export const NEARBY_M = 1000;
const WATCH_EDGE_M = 1000;

export interface AreaReport {
  level: AreaLevel;
  /** Distance to the nearest danger zone's edge (0 when inside). */
  zoneEdgeM: number | null;
  zoneDirection: Bi | null;
  nearby: { report: MapReport; status: Status; distanceM: number }[];
  verifiedNearby: number;
  spot: { spot: SafeSpot; distanceM: number } | null;
  /** Ask the person to report their own situation. */
  askToReport: boolean;
}

const directions: Bi[] = [
  { en: 'north', hi: 'उत्तर' },
  { en: 'northeast', hi: 'उत्तर-पूर्व' },
  { en: 'east', hi: 'पूर्व' },
  { en: 'southeast', hi: 'दक्षिण-पूर्व' },
  { en: 'south', hi: 'दक्षिण' },
  { en: 'southwest', hi: 'दक्षिण-पश्चिम' },
  { en: 'west', hi: 'पश्चिम' },
  { en: 'northwest', hi: 'उत्तर-पश्चिम' },
];

export function direction(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): Bi {
  const east = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  const angle = Math.atan2(east, to.lat - from.lat);
  return directions[(Math.round((angle * 4) / Math.PI) + 8) % 8]!;
}

export function assessArea(
  at: { lat: number; lng: number },
  all: MapReport[],
  spots: SafeSpot[],
  zones = dangerZones(all),
): AreaReport {
  const nearby = all
    .filter((report) => report.origin !== 'news')
    .map((report) => ({ report, status: statusOf(report, all), distanceM: distanceM(at, report) }))
    .filter((n) => n.distanceM <= NEARBY_M && !n.report.mine)
    .sort((a, b) => a.distanceM - b.distanceM);
  const edges = zones.map((z) => Math.max(0, distanceM(at, z) - z.radiusM));
  const zoneEdgeM = edges.length ? Math.min(...edges) : null;
  const level: AreaLevel =
    zoneEdgeM === 0
      ? 'danger'
      : (zoneEdgeM !== null && zoneEdgeM <= WATCH_EDGE_M) ||
          nearby.some((n) => n.status === 'verified')
        ? 'watch'
        : 'clear';
  const safe = spots
    .filter((s) => !zones.some((z) => distanceM(s, z) <= z.radiusM))
    .map((spot) => ({ spot, distanceM: distanceM(at, spot) }))
    .sort((a, b) => a.distanceM - b.distanceM);
  return {
    level,
    zoneEdgeM,
    zoneDirection: zoneEdgeM ? direction(at, zones[edges.indexOf(zoneEdgeM)]!) : null,
    nearby,
    verifiedNearby: nearby.filter((n) => n.status === 'verified').length,
    spot: safe[0] ?? null,
    askToReport: level === 'danger',
  };
}

/** Plain, calm steps: what to do comes first. */
export function areaAdvice(level: AreaLevel): Bi[] {
  if (level === 'danger') {
    return [
      {
        en: 'Move to higher ground or an upper floor now, calmly.',
        hi: 'शांति से अभी ऊँची जगह या ऊपरी मंज़िल पर जाएँ।',
      },
      {
        en: 'Keep children, elderly and anyone unwell with you.',
        hi: 'बच्चों, बुज़ुर्गों और बीमार लोगों को साथ रखें।',
      },
      { en: 'Do not walk or drive through moving water.', hi: 'बहते पानी में न चलें, न गाड़ी चलाएँ।' },
      { en: 'Stay away from electric poles and wires.', hi: 'बिजली के खंभों और तारों से दूर रहें।' },
      { en: 'If anyone is trapped or hurt, call 112.', hi: 'कोई फँसा या घायल हो तो 112 पर कॉल करें।' },
    ];
  }
  if (level === 'watch') {
    return [
      {
        en: 'Keep your phone charged and water, medicines and documents ready.',
        hi: 'फ़ोन चार्ज रखें; पानी, दवाइयाँ और कागज़ तैयार रखें।',
      },
      {
        en: 'Know your way to the nearest higher ground.',
        hi: 'पास की ऊँची जगह तक का रास्ता जान लें।',
      },
      {
        en: 'Check official notices before you share messages.',
        hi: 'संदेश आगे भेजने से पहले सरकारी सूचना देखें।',
      },
    ];
  }
  return [
    {
      en: 'The map can miss hazards. Check official updates and conditions around you.',
      hi: 'नक्शे पर सभी ख़तरे नहीं दिख सकते। सरकारी सूचनाएँ और आसपास की स्थिति देखते रहें।',
    },
  ];
}

// ---------- safe routes ----------

const CELL_M = 110;

interface Grid {
  lat0: number;
  lng0: number;
  w: number;
  h: number;
  kx: number;
  ky: number;
}

function makeGrid(points: { lat: number; lng: number }[], padM: number): Grid {
  const lat0 = Math.min(...points.map((p) => p.lat));
  const lat1 = Math.max(...points.map((p) => p.lat));
  const lng0 = Math.min(...points.map((p) => p.lng));
  const lng1 = Math.max(...points.map((p) => p.lng));
  const ky = 110570 / CELL_M; // cells per degree latitude
  const kx = (111320 * Math.cos((((lat0 + lat1) / 2) * Math.PI) / 180)) / CELL_M;
  const padLat = padM / 110570;
  const padLng = (padM / 110570) * (ky / kx);
  const g = { lat0: lat0 - padLat, lng0: lng0 - padLng, w: 0, h: 0, kx, ky };
  g.w = Math.ceil((lng1 + padLng - g.lng0) * kx) + 1;
  g.h = Math.ceil((lat1 + padLat - g.lat0) * ky) + 1;
  return g;
}

const cellOf = (g: Grid, p: { lat: number; lng: number }) => ({
  x: Math.round((p.lng - g.lng0) * g.kx),
  y: Math.round((p.lat - g.lat0) * g.ky),
});
const pointOf = (g: Grid, x: number, y: number) => ({
  lat: g.lat0 + y / g.ky,
  lng: g.lng0 + x / g.kx,
});

/** Cost of entering each cell: high inside a zone (deeper is worse), plus how busy it already is. */
function costField(g: Grid, zones: Zone[], load: Float32Array) {
  const cost = new Float32Array(g.w * g.h);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const p = pointOf(g, x, y);
      let c = 1;
      for (const z of zones) {
        const d = distanceM(p, z);
        if (d < z.radiusM) c += 30 + 40 * (1 - d / z.radiusM);
        else if (d < z.radiusM + 250) c += 4;
      }
      cost[y * g.w + x] = c + load[y * g.w + x]!;
    }
  }
  return cost;
}

function aStar(
  g: Grid,
  cost: Float32Array,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const n = g.w * g.h;
  const dist = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const open: [number, number][] = []; // [f, index] binary heap
  const push = (f: number, i: number) => {
    open.push([f, i]);
    let k = open.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (open[p]![0] <= open[k]![0]) break;
      [open[p], open[k]] = [open[k]!, open[p]!];
      k = p;
    }
  };
  const pop = () => {
    const top = open[0]!;
    const last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1,
          r = l + 1;
        let m = k;
        if (l < open.length && open[l]![0] < open[m]![0]) m = l;
        if (r < open.length && open[r]![0] < open[m]![0]) m = r;
        if (m === k) break;
        [open[m], open[k]] = [open[k]!, open[m]!];
        k = m;
      }
    }
    return top;
  };
  const idx = (x: number, y: number) => y * g.w + x;
  const hScore = (x: number, y: number) => Math.hypot(x - to.x, y - to.y);
  const s = idx(from.x, from.y);
  const goal = idx(to.x, to.y);
  dist[s] = 0;
  push(hScore(from.x, from.y), s);
  const steps = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ] as const;
  while (open.length) {
    const [, i] = pop();
    if (i === goal) break;
    const x = i % g.w,
      y = (i / g.w) | 0;
    for (const [dx, dy, len] of steps) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const j = idx(nx, ny);
      const nd = dist[i]! + len * cost[j]!;
      if (nd < dist[j]!) {
        dist[j] = nd;
        prev[j] = i;
        push(nd + hScore(nx, ny), j);
      }
    }
  }
  if (!Number.isFinite(dist[goal]!)) return null;
  const cells: number[] = [];
  for (let i = goal; i !== -1; i = prev[i]!) cells.push(i);
  return { cells: cells.reverse(), cost: dist[goal]! };
}

/** Keeps every 3rd cell plus the ends, so the line on the map is smooth. */
function simplify(g: Grid, cells: number[]) {
  const keep = cells.filter((_, i) => i === 0 || i === cells.length - 1 || i % 3 === 0);
  return keep.map((c) => {
    const p = pointOf(g, c % g.w, (c / g.w) | 0);
    return [p.lat, p.lng] as [number, number];
  });
}

export interface RouteAssignment {
  personId: string;
  spotId: string;
  path: [number, number][];
  lengthM: number;
}

/**
 * Plans a route for each person to a safe spot, one person at a time. Each planned route makes
 * the cells it uses, and its spot, more expensive for the next person, so people spread across
 * different spots and different streets instead of all taking the same way.
 */
export function assignRoutes(
  people: { id: string; lat: number; lng: number }[],
  spots: SafeSpot[],
  zones: Zone[],
): RouteAssignment[] {
  const usable = spots.filter((s) => !zones.some((z) => distanceM(s, z) <= z.radiusM));
  if (!people.length || !usable.length) return [];
  const g = makeGrid([...people, ...usable], 800);
  const load = new Float32Array(g.w * g.h);
  const taken = new Map<string, number>();
  const out: RouteAssignment[] = [];
  for (const person of people) {
    const cost = costField(g, zones, load);
    let best: { spot: SafeSpot; cells: number[]; score: number } | null = null;
    for (const spot of usable) {
      const r = aStar(g, cost, cellOf(g, person), cellOf(g, spot));
      if (!r) continue;
      const crowd = (taken.get(spot.id) ?? 0) / spot.capacity;
      const score = r.cost * (1 + crowd * 0.6);
      if (!best || score < best.score) best = { spot, cells: r.cells, score };
    }
    if (!best) continue;
    taken.set(best.spot.id, (taken.get(best.spot.id) ?? 0) + 1);
    // Make this route and its neighbours busier for the people planned after this one.
    for (const c of best.cells) {
      const x = c % g.w,
        y = (c / g.w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < g.w && ny < g.h) {
            load[ny * g.w + nx]! += dx || dy ? 0.6 : 1.2;
          }
        }
      }
    }
    const path = simplify(g, best.cells);
    path[0] = [person.lat, person.lng];
    path[path.length - 1] = [best.spot.lat, best.spot.lng];
    let lengthM = 0;
    for (let i = 1; i < path.length; i++) {
      lengthM += distanceM(
        { lat: path[i - 1]![0], lng: path[i - 1]![1] },
        { lat: path[i]![0], lng: path[i]![1] },
      );
    }
    out.push({ personId: person.id, spotId: best.spot.id, path, lengthM });
  }
  return out;
}
