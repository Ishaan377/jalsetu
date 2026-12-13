/**
 * The "My area" tab: the live map, the area report for where you are, and the guided simulation.
 * It keeps its own small state and DOM so the map is never rebuilt by the app's re-renders.
 */
import { areaAdvice, assessArea, assignRoutes, dangerZones, statusOf } from '../../core/area.js';
import type {
  AreaReport,
  MapReport,
  ReportKind,
  RouteAssignment,
  SafeSpot,
  Status,
} from '../../core/area.js';
import { at } from '../../core/areaText.js';
import type { PublicReport } from '../../core/live.js';
import { REGIONS, REGION_IDS, regionAt } from '../../core/regions.js';
import type { RegionId } from '../../core/regions.js';
import type { OfficialAlert } from '../../server/alerts.js';
import { openDrawer } from '../drawer.js';
import type { Drawer } from '../drawer.js';
import { watchFix } from '../location.js';
import { myReports } from '../myReports.js';
import type { MyReport } from '../myReports.js';
import type { Bi, GeoFix, Lang } from '../../core/types.js';
import { h } from '../dom.js';
import type { AreaMap, MarkerContent } from '../areaMap.js';
import { SIM_HOME, SIM_PEOPLE, SIM_SPOTS, SIM_STEPS } from '../sim/flood.js';
import type { SimAction } from '../sim/flood.js';

export interface AreaContext {
  lang(): Lang;
  fix(): GeoFix | null;
  requestFix(): Promise<GeoFix | null>;
  /** Stores a fix from live tracking without re-rendering the app. */
  setFix(f: GeoFix): void;
}

export const KIND_LABEL: Record<ReportKind, Bi> = {
  flood: { en: 'Flooding', hi: 'बाढ़' },
  waterlogging: { en: 'Waterlogging', hi: 'जलजमाव' },
  road_blocked: { en: 'Road blocked', hi: 'सड़क बंद' },
  power: { en: 'Electricity danger', hi: 'बिजली का ख़तरा' },
  rescue: { en: 'People need help', hi: 'लोगों को मदद चाहिए' },
  other: { en: 'Other', hi: 'अन्य' },
};

interface Notice {
  id: number;
  title: Bi;
  body: Bi;
  urgent: boolean;
  /** Clock time it was issued (simulation time during the simulation). */
  at: number;
  source: string;
}

const SIM_SOURCE = 'Sample: Patna district administration';

export function createAreaTab(ctx: AreaContext) {
  const el = h('section', { class: 'area', 'aria-labelledby': 'area-title' });
  const mapHost = h('div', { class: 'area-map', id: 'area-map' });
  const toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
  const mapWrap = h('div', { class: 'map-wrap' }, mapHost, toasts);
  let map: AreaMap | null = null;
  let mapLoading = false;

  let sim = false;
  let stepIdx = -1;
  let paused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let simReports: MapReport[] = [];
  let simYou = { ...SIM_HOME };
  let clock = Date.now();
  let report: AreaReport | null = null;
  let asking = false;
  let answered = false;
  let routes: RouteAssignment[] = [];
  let arrived: SafeSpot | null = null;
  let notices: Notice[] = [];
  let noticeId = 0;
  let locating = false;
  let locDenied = false;
  let rain = 0;
  let autoAnswer: ReturnType<typeof setTimeout> | undefined;
  let simMine: MapReport[] = [];
  let noticeLog: Notice[] = [];

  // live mode
  let region: RegionId = 'patna';
  let regionPicked = false;
  let live: PublicReport[] = [];
  let liveState: 'loading' | 'ok' | 'off' | 'error' = 'loading';
  let alerts: OfficialAlert[] = [];
  let alertsState: 'loading' | 'ok' | 'error' = 'loading';
  let liveTimer: ReturnType<typeof setInterval> | undefined;
  let alertTimer: ReturnType<typeof setInterval> | undefined;
  let alertsRegion: RegionId | null = null;
  let tracking = false;
  let trackLost = false;
  let stopWatch: (() => void) | null = null;
  let drawer: Drawer | null = null;
  let sentNote: 'sentShared' | 'sentLocal' | null = null;

  const L = () => ctx.lang();
  const now = () => (sim ? clock : Date.now());
  const liveMaps = (): MapReport[] =>
    live.map((r) => ({
      id: r.id,
      lat: r.lat,
      lng: r.lng,
      kind: r.kind,
      severity: r.severity,
      text: r.title ?? KIND_LABEL[r.kind],
      at: r.at,
      origin: 'resident',
      status: r.status,
      mine: myReports.list().some((m) => m.remoteId === r.id),
    }));
  /** Everything the rules work on: in live mode this includes reports still waiting. */
  const reports = () => (sim ? [...simReports, ...simMine] : liveMaps());
  const spots = () => (sim ? SIM_SPOTS : []);
  const youPos = () => {
    if (sim) return simYou;
    const f = ctx.fix();
    return f ? { lat: f.lat, lng: f.lng } : null;
  };

  // ---------- marker content ----------

  function badgeFor(r: MapReport, s: Status): HTMLElement {
    if (r.origin === 'official')
      return h('span', { class: 'rb rb-official', 'aria-hidden': 'true' }, '★');
    if (r.origin === 'news') return h('span', { class: 'rb rb-news', 'aria-hidden': 'true' }, 'N');
    return h('span', { class: `rb rb-${s}`, 'aria-hidden': 'true' }, s === 'verified' ? '✓' : '?');
  }

  function statusChip(r: MapReport, s: Status) {
    const lang = L();
    if (r.origin === 'official')
      return h('span', { class: 'chip chip-official' }, '★ ', at('official', lang));
    if (r.origin === 'news') return h('span', { class: 'chip chip-news' }, at('news', lang));
    return s === 'verified'
      ? h('span', { class: 'chip chip-verified' }, '✓ ', at('verified', lang))
      : h('span', { class: 'chip chip-unconfirmed' }, '? ', at('unconfirmed', lang));
  }

  function ago(t: number) {
    const m = Math.max(0, Math.round((now() - t) / 60000));
    return m < 1 ? at('justNow', L()) : at('ago', L(), { n: m });
  }

  function content(r: MapReport, s: Status): MarkerContent {
    const lang = L();
    const label = `${KIND_LABEL[r.kind][lang]}, ${r.origin === 'resident' ? at(s === 'verified' ? 'verified' : 'unconfirmed', lang) : at(r.origin === 'official' ? 'official' : 'news', lang)}`;
    return {
      badge: badgeFor(r, s),
      label,
      card: () =>
        h(
          'div',
          { class: 'rcard' },
          h(
            'div',
            { class: 'rcard-top' },
            h('strong', {}, KIND_LABEL[r.kind][lang]),
            statusChip(r, s),
          ),
          r.text[lang] && r.text[lang] !== KIND_LABEL[r.kind][lang]
            ? h('p', { class: 'rcard-text' }, r.text[lang])
            : null,
          r.photo
            ? h('img', {
                src: r.photo,
                alt: at('photoOf', lang),
                class: 'rcard-img',
                width: 240,
                height: 150,
                loading: 'lazy',
              })
            : null,
          h(
            'p',
            { class: 'rcard-meta' },
            ago(r.at),
            r.sourceName ? ` · ${r.sourceName}` : '',
            r.mine ? ` · ${at('mine', lang)}` : '',
          ),
        ),
    };
  }

  // ---------- map sync ----------

  function syncMap() {
    if (!map) return;
    const all = reports();
    const items = all.map((report) => ({ report, status: statusOf(report, all) }));
    // On the real map, only confirmed reports are shown; the rest wait in My reports.
    map.setReports(sim ? items : items.filter((i) => i.status === 'verified'), content);
    map.setZones(dangerZones(all));
    map.setSpots(spots(), (s) => s.name[L()]);
    map.setYou(youPos(), at('lgYou', L()));
    map.setRain(rain);
  }

  async function ensureMap() {
    if (map || mapLoading) return;
    mapLoading = true;
    const { openAreaMap } = await import('../areaMap.js');
    map = await openAreaMap(mapHost, at('mapLabel', L()));
    mapLoading = false;
    const p = youPos();
    if (p && !sim) map.focus(p.lat, p.lng, 14);
    else if (!sim) focusRegion();
    syncMap();
  }

  function focusRegion() {
    const r = REGIONS[region];
    map?.focus(r.center[0], r.center[1], r.zoom);
  }

  // ---------- live data ----------

  async function loadLive() {
    if (sim) return;
    try {
      const res = await fetch(`/api/reports?region=${region}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 503 || res.status === 404) {
        liveState = 'off';
        live = [];
      } else if (!res.ok) {
        liveState = 'error';
      } else {
        live = ((await res.json()) as { reports: PublicReport[] }).reports;
        liveState = 'ok';
        myReports.sync(live);
      }
    } catch {
      liveState = 'error';
    }
    if (sim) return;
    syncMap();
    render();
  }

  async function loadAlerts() {
    const want = region;
    if (alertsRegion !== want) {
      alerts = [];
      alertsState = 'loading';
    }
    try {
      const res = await fetch(`/api/alerts?region=${want}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { alerts: OfficialAlert[] };
      if (want !== region) return;
      alerts = body.alerts;
      alertsState = 'ok';
      alertsRegion = want;
    } catch {
      if (want !== region) return;
      alertsState = 'error';
      alertsRegion = want;
    }
    render();
    drawer?.refresh();
  }

  function startPolling() {
    clearInterval(liveTimer);
    clearInterval(alertTimer);
    void loadLive();
    void loadAlerts();
    liveTimer = setInterval(() => void loadLive(), 60_000);
    alertTimer = setInterval(() => void loadAlerts(), 5 * 60_000);
  }

  function stopPolling() {
    clearInterval(liveTimer);
    clearInterval(alertTimer);
  }

  function setRegion(r: RegionId, byUser: boolean) {
    if (byUser) regionPicked = true;
    if (r === region) return;
    region = r;
    report = null;
    routes = [];
    map?.setRoutes(null, []);
    live = [];
    liveState = 'loading';
    if (!sim) {
      focusRegion();
      startPolling();
    }
    render();
  }

  function followFix(f: GeoFix) {
    const r = regionAt(f.lat, f.lng);
    if (r && !regionPicked) setRegion(r, false);
  }

  // ---------- live location ----------

  function startTracking() {
    stopWatch?.();
    tracking = true;
    trackLost = false;
    let first = true;
    stopWatch = watchFix(
      (f) => {
        ctx.setFix(f);
        trackLost = false;
        followFix(f);
        if (!sim) {
          map?.setYou({ lat: f.lat, lng: f.lng }, at('lgYou', L()));
          if (first) map?.focus(f.lat, f.lng, 15);
          if (report) report = assessArea({ lat: f.lat, lng: f.lng }, reports(), spots());
        }
        if (first) render();
        else renderTrack();
        first = false;
      },
      () => {
        trackLost = true;
        tracking = false;
        stopWatch?.();
        stopWatch = null;
        render();
      },
    );
    render();
  }

  function stopTracking() {
    stopWatch?.();
    stopWatch = null;
    tracking = false;
    render();
    drawer?.refresh();
  }

  const trackSlot = h('div', { class: 'track-slot' });
  function renderTrack() {
    const lang = L();
    const f = ctx.fix();
    trackSlot.replaceChildren(
      h(
        'div',
        { class: `track${tracking ? ' track-on' : ''}` },
        h('span', { class: 'track-dot', 'aria-hidden': 'true' }),
        h(
          'span',
          { class: 'track-text', role: 'status' },
          tracking ? at('trackOn', lang) : at('trackOff', lang),
          tracking && f ? ` · ±${Math.round(f.accuracyM)} m` : '',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-secondary btn-sm',
            onClick: () => (tracking ? stopTracking() : startTracking()),
          },
          at(tracking ? 'trackStop' : 'trackStart', lang),
        ),
      ),
      trackLost ? h('p', { class: 'note warn small' }, at('trackLost', lang)) : h('span', {}),
    );
  }

  // ---------- actions ----------

  function genReport() {
    const p = youPos();
    if (!p) return void useLocation(true);
    const all = reports();
    report = assessArea(p, all, spots());
    if (report.level !== 'danger') asking = false;
    render();
  }

  function showRoute() {
    const p = youPos();
    if (!p) return;
    const zones = dangerZones(reports());
    const people = [{ id: 'you', ...p }, ...(sim ? SIM_PEOPLE : [])];
    routes = assignRoutes(people, spots(), zones);
    const mine = routes.find((r) => r.personId === 'you') ?? null;
    map?.setRoutes(
      mine?.path ?? null,
      routes.filter((r) => r.personId !== 'you'),
    );
    render();
  }

  function answer(kind: 'safe' | 'water' | 'help') {
    clearTimeout(autoAnswer);
    const p = youPos();
    if (!p) return;
    const text: Record<typeof kind, Bi> = {
      safe: { en: 'I am safe for now.', hi: 'मैं अभी सुरक्षित हूँ।' },
      water: { en: 'Water is rising at my place.', hi: 'मेरी जगह पानी बढ़ रहा है।' },
      help: { en: 'I need help to leave.', hi: 'मुझे निकलने में मदद चाहिए।' },
    };
    const k: ReportKind = kind === 'help' ? 'rescue' : kind === 'water' ? 'flood' : 'other';
    const sev = kind === 'help' ? 3 : kind === 'water' ? 2 : 1;
    if (sim) {
      simMine.push({
        id: `sim-mine-${Date.now()}`,
        lat: p.lat,
        lng: p.lng,
        kind: k,
        severity: sev,
        at: now(),
        origin: 'resident',
        text: text[kind],
        mine: true,
      });
    } else if (kind !== 'safe') {
      void myReports
        .add({ lat: p.lat, lng: p.lng, kind: k, severity: sev, text: text[kind][L()], preset: kind })
        .then((m) => {
          sentNote = m.state === 'sent' ? 'sentShared' : 'sentLocal';
          void loadLive();
        });
    }
    answered = true;
    asking = false;
    syncMap();
    genReport();
  }

  function pushNotice(n: Omit<Notice, 'id' | 'at' | 'source'>) {
    const full = { ...n, id: ++noticeId, at: now(), source: SIM_SOURCE };
    notices = [...notices.slice(-1), full];
    noticeLog = [full, ...noticeLog];
    renderToasts();
    drawer?.refresh();
  }

  async function useLocation(thenReport = false) {
    locating = true;
    locDenied = false;
    render();
    const f = await ctx.requestFix();
    locating = false;
    locDenied = !f;
    render();
    if (f) {
      followFix(f);
      map?.focus(f.lat, f.lng, 14);
      syncMap();
      if (thenReport) genReport();
    }
  }

  // ---------- simulation ----------

  async function apply(a: SimAction, instant: boolean) {
    switch (a.type) {
      case 'rain':
        rain = a.level;
        map?.setRain(rain);
        break;
      case 'reports':
        simReports = [...simReports, ...a.reports];
        syncMap();
        break;
      case 'notice':
        pushNotice({ title: a.title, body: a.body, urgent: !!a.urgent });
        break;
      case 'areaReport':
        genReport();
        break;
      case 'askReport':
        asking = !answered;
        render();
        if (!instant && asking) autoAnswer = setTimeout(() => answer('water'), 5000);
        break;
      case 'routes':
        showRoute();
        break;
      case 'walk': {
        const mine = routes.find((r) => r.personId === 'you');
        const others = routes.filter((r) => r.personId !== 'you');
        if (mine && map) await map.walk(instant ? null : mine.path, others, instant ? 0 : 9000);
        if (mine) {
          const end = mine.path[mine.path.length - 1]!;
          simYou = { lat: end[0], lng: end[1] };
          map?.setYou(simYou, at('lgYou', L()));
        }
        break;
      }
      case 'arrive': {
        const mine = routes.find((r) => r.personId === 'you');
        arrived = SIM_SPOTS.find((s) => s.id === mine?.spotId) ?? null;
        if (arrived) simYou = { lat: arrived.lat, lng: arrived.lng };
        map?.setRoutes(null, []);
        syncMap();
        break;
      }
      case 'focus':
        if (!instant) map?.focus(a.lat, a.lng, a.zoom);
        break;
    }
  }

  async function runStep(i: number, instant = false) {
    clearTimeout(timer);
    stepIdx = i;
    const step = SIM_STEPS[i]!;
    clock = step.clock;
    render();
    for (const a of step.actions) await apply(a, instant);
    render();
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (!sim || paused || stepIdx >= SIM_STEPS.length - 1) return;
    timer = setTimeout(() => void runStep(stepIdx + 1), SIM_STEPS[stepIdx]!.seconds * 1000);
  }

  async function startSim() {
    stopSim(false);
    sim = true;
    paused = false;
    simReports = [];
    simYou = { ...SIM_HOME };
    report = null;
    answered = false;
    routes = [];
    arrived = null;
    notices = [];
    noticeLog = [];
    simMine = [];
    stopPolling();
    await ensureMap();
    map?.setRoutes(null, []);
    syncMap();
    await runStep(0);
    el.querySelector<HTMLElement>('.sim-panel')?.focus();
  }

  function stopSim(rerender = true) {
    clearTimeout(timer);
    clearTimeout(autoAnswer);
    const was = sim;
    sim = false;
    stepIdx = -1;
    rain = 0;
    report = null;
    asking = false;
    routes = [];
    arrived = null;
    notices = [];
    noticeLog = [];
    simMine = [];
    if (was) {
      map?.setRoutes(null, []);
      syncMap();
      const p = youPos();
      if (p) map?.focus(p.lat, p.lng, 14);
      else focusRegion();
      startPolling();
    }
    if (rerender) render();
    renderToasts();
  }

  async function skipToEnd() {
    clearTimeout(timer);
    for (let i = stepIdx + 1; i < SIM_STEPS.length; i++) await runStep(i, true);
    const last = SIM_STEPS[SIM_STEPS.length - 1]!;
    for (const a of last.actions) if (a.type === 'focus') map?.focus(a.lat, a.lng, a.zoom);
  }

  // ---------- rendering ----------

  function renderToasts() {
    const lang = L();
    toasts.replaceChildren(
      ...notices.map((n) =>
        h(
          'div',
          { class: `toast${n.urgent ? ' toast-urgent' : ''}`, role: n.urgent ? 'alert' : 'status' },
          h('p', { class: 'toast-kicker' }, at(n.urgent ? 'urgent' : 'notice', lang)),
          h('p', { class: 'toast-title' }, n.title[lang]),
          h('p', { class: 'toast-body' }, n.body[lang]),
          h(
            'div',
            { class: 'row' },
            n.urgent && !routes.length
              ? h(
                  'button',
                  { type: 'button', class: 'btn btn-primary btn-sm', onClick: showRoute },
                  at('showRoute', lang),
                )
              : null,
            h(
              'button',
              {
                type: 'button',
                class: 'btn-text',
                onClick: () => {
                  notices = notices.filter((x) => x.id !== n.id);
                  renderToasts();
                },
              },
              at('dismiss', lang),
            ),
          ),
        ),
      ),
    );
  }

  function bandsHeading(r: AreaReport, lang: Lang) {
    const key =
      r.level === 'danger' ? 'levelDanger' : r.level === 'watch' ? 'levelWatch' : 'levelClear';
    return h('h3', { class: `area-band area-${r.level}` }, at(key, lang));
  }

  function renderReport(lang: Lang) {
    if (!report) return null;
    const r = report;
    const mine = routes.find((x) => x.personId === 'you');
    const spot = mine ? spots().find((s) => s.id === mine.spotId) : r.spot?.spot;
    return h(
      'div',
      { class: 'card area-report', id: 'area-report', tabindex: -1 },
      bandsHeading(r, lang),
      arrived
        ? h('p', { class: 'note ok' }, at('arrived', lang, { name: arrived.name[lang] }))
        : null,
      h('h4', {}, at('whatToDo', lang)),
      h('ol', { class: 'steps-list' }, ...areaAdvice(r.level).map((a) => h('li', {}, a[lang]))),
      h(
        'ul',
        { class: 'facts' },
        r.zoneEdgeM !== null && r.zoneEdgeM > 0
          ? h('li', {}, at('zoneDistance', lang, { km: (r.zoneEdgeM / 1000).toFixed(1) }))
          : null,
        h('li', {}, at('nearbyCount', lang, { n: r.nearby.length, v: r.verifiedNearby })),
        r.spot
          ? h(
              'li',
              {},
              at('nearestSpot', lang, {
                name: r.spot.spot.name[lang],
                km: (r.spot.distanceM / 1000).toFixed(1),
              }),
            )
          : null,
      ),
      r.level === 'danger' && r.spot && !mine
        ? h(
            'button',
            { type: 'button', class: 'btn btn-primary', onClick: showRoute },
            at('showRoute', lang),
          )
        : null,
      mine && spot
        ? h(
            'div',
            { class: 'route-info' },
            h(
              'p',
              {},
              h(
                'strong',
                {},
                at('routeLen', lang, {
                  km: (mine.lengthM / 1000).toFixed(1),
                  name: spot.name[lang],
                }),
              ),
            ),
            h('p', { class: 'small muted' }, at('routeNote', lang)),
          )
        : null,
      r.level === 'danger'
        ? h('p', { class: 'small' }, h('a', { href: 'tel:112' }, at('helpCall', lang)))
        : null,
    );
  }

  function renderAsk(lang: Lang) {
    if (!asking && !answered) return null;
    if (!asking && answered && report?.level !== 'danger') return null;
    if (!asking) return h('p', { class: 'note ok', role: 'status' }, at('askThanks', lang));
    return h(
      'div',
      { class: 'card ask', role: 'group', 'aria-labelledby': 'ask-title' },
      h('h3', { id: 'ask-title' }, at('askTitle', lang)),
      h('p', { class: 'small muted' }, at('askBody', lang)),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: () => answer('safe') },
          at('askSafe', lang),
        ),
        h(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: () => answer('water') },
          at('askWater', lang),
        ),
        h(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: () => answer('help') },
          at('askHelp', lang),
        ),
      ),
    );
  }

  function renderSim(lang: Lang) {
    if (!sim || stepIdx < 0) return null;
    const step = SIM_STEPS[stepIdx]!;
    const last = stepIdx >= SIM_STEPS.length - 1;
    return h(
      'div',
      { class: 'sim-panel', tabindex: -1, 'aria-live': 'polite' },
      h(
        'div',
        { class: 'sim-progress', 'aria-hidden': 'true' },
        ...SIM_STEPS.map((_, i) => h('span', { class: i <= stepIdx ? 'on' : '' })),
      ),
      h('p', { class: 'small muted' }, at('step', lang, { i: stepIdx + 1, n: SIM_STEPS.length })),
      h('h3', {}, step.title[lang]),
      h('p', {}, step.caption[lang]),
      h(
        'div',
        { class: 'row' },
        !last
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary',
                onClick: () => {
                  paused = !paused;
                  if (paused) clearTimeout(timer);
                  else schedule();
                  render();
                },
              },
              at(paused ? 'resume' : 'pause', lang),
            )
          : null,
        !last
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn btn-primary',
                onClick: () => void runStep(stepIdx + 1),
              },
              at('next', lang),
            )
          : null,
        !last
          ? h(
              'button',
              { type: 'button', class: 'btn-text', onClick: () => void skipToEnd() },
              at('skip', lang),
            )
          : null,
        h(
          'button',
          { type: 'button', class: 'btn-text', onClick: () => stopSim() },
          at('stopSim', lang),
        ),
      ),
    );
  }

  function renderBanner(lang: Lang) {
    if (sim) return h('p', { class: 'sim-badge', role: 'note' }, at('simBadge', lang));
    const f = ctx.fix();
    if (locating) return h('p', { class: 'note', role: 'status' }, at('locating', lang));
    const out: (Node | null)[] = [];
    if (f && !regionAt(f.lat, f.lng))
      out.push(h('p', { class: 'note warn', role: 'note' }, at('outsideAll', lang)));
    else if (!f) out.push(h('p', { class: 'note' }, at(locDenied ? 'locDenied' : 'noFix', lang)));
    if (sentNote) out.push(h('p', { class: 'note ok', role: 'status' }, at(sentNote, lang)));
    if (liveState === 'off') out.push(h('p', { class: 'note' }, at('liveOff', lang)));
    else if (liveState === 'error') out.push(h('p', { class: 'note warn' }, at('liveError', lang)));
    else if (liveState === 'ok') {
      const verified = live.filter((r) => r.status === 'verified').length;
      const waiting = live.length - verified;
      if (!verified)
        out.push(
          h('p', { class: 'note' }, at('liveNone', lang, { region: REGIONS[region].name[lang] })),
        );
      if (waiting)
        out.push(h('p', { class: 'small muted' }, at('liveWaiting', lang, { n: waiting })));
    }
    if (region === 'udupi') out.push(h('p', { class: 'small muted' }, at('reportTabNote', lang)));
    const parts = out.filter((x): x is Node => x !== null);
    return parts.length ? h('div', { class: 'banner-stack' }, ...parts) : null;
  }

  function regionChips(lang: Lang) {
    if (sim) return null;
    return h(
      'div',
      { class: 'region-chips', role: 'group', 'aria-label': at('regionsLabel', lang) },
      ...REGION_IDS.map((id) =>
        h(
          'button',
          {
            type: 'button',
            class: `region-chip${id === region ? ' on' : ''}`,
            'aria-pressed': id === region ? 'true' : 'false',
            onClick: () => setRegion(id, true),
          },
          REGIONS[id].name[lang],
        ),
      ),
    );
  }

  function when(t: number | null, lang: Lang) {
    if (t === null) return '';
    const d = new Date(t);
    return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  const safeAlertLink = (l: string | null) => {
    if (!l) return null;
    try {
      const u = new URL(l);
      return u.protocol === 'https:' && u.hostname === 'sachet.ndma.gov.in' ? u.href : null;
    } catch {
      return null;
    }
  };

  /** One list entry for an announcement, official or sample. */
  function annItem(
    lang: Lang,
    a: {
      title: string;
      body: string;
      source: string;
      at: number | null;
      urgent: boolean;
      link?: string | null;
    },
  ) {
    const link = safeAlertLink(a.link ?? null);
    return h(
      'li',
      { class: `ann${a.urgent ? ' ann-urgent' : ''}` },
      h(
        'p',
        { class: 'ann-top' },
        h('span', { class: 'chip chip-official' }, '★ ', at('official', lang)),
        a.urgent ? h('span', { class: 'chip chip-urgent' }, at('annUrgent', lang)) : null,
        h('span', { class: 'ann-time' }, when(a.at, lang)),
      ),
      h('p', { class: 'ann-title' }, a.title),
      a.body && a.body !== a.title ? h('p', { class: 'ann-body' }, a.body) : null,
      h(
        'p',
        { class: 'ann-src' },
        a.source,
        link ? ' · ' : '',
        link
          ? h(
              'a',
              { href: link, target: '_blank', rel: 'noopener noreferrer' },
              at('annOpen', lang),
            )
          : null,
      ),
    );
  }

  function annList(lang: Lang, limit?: number): Node[] {
    if (sim) {
      const items = noticeLog.slice(0, limit ?? noticeLog.length);
      if (!items.length)
        return [
          h(
            'p',
            { class: 'small muted' },
            at('annEmpty', lang, { region: REGIONS.patna.name[lang] }),
          ),
        ];
      return [
        h(
          'ul',
          { class: 'ann-list' },
          ...items.map((n) =>
            annItem(lang, {
              title: n.title[lang],
              body: n.body[lang],
              source: n.source,
              at: n.at,
              urgent: n.urgent,
            }),
          ),
        ),
      ];
    }
    if (alertsState === 'loading')
      return [h('p', { class: 'small muted', role: 'status' }, at('annLoading', lang))];
    if (alertsState === 'error')
      return [h('p', { class: 'note warn small' }, at('annError', lang))];
    const items = alerts.slice(0, limit ?? alerts.length);
    const parts: Node[] = [];
    if (!items.length)
      parts.push(
        h(
          'p',
          { class: 'small muted' },
          at('annEmpty', lang, { region: REGIONS[region].name[lang] }),
        ),
      );
    else parts.push(h('ul', { class: 'ann-list' }, ...items.map((a) => annItem(lang, a))));
    parts.push(h('p', { class: 'ann-note' }, at('annSource', lang)));
    return parts;
  }

  function renderAnnouncements(lang: Lang) {
    const count = sim ? noticeLog.length : alerts.length;
    const urgent = sim ? noticeLog.some((n) => n.urgent) : alerts.some((a) => a.urgent);
    return h(
      'aside',
      { class: `ann-panel${urgent ? ' ann-panel-urgent' : ''}`, 'aria-labelledby': 'ann-title' },
      h(
        'h3',
        { id: 'ann-title', class: 'ann-head' },
        h('span', { class: 'ann-star', 'aria-hidden': 'true' }, '★'),
        sim ? at('annSim', lang) : at('announcements', lang),
        count ? h('span', { class: 'ann-count' }, String(count)) : null,
      ),
      ...annList(lang, 3),
      count > 3
        ? h(
            'button',
            { type: 'button', class: 'btn-text', onClick: () => openMenu('ann') },
            at('annAll', lang),
          )
        : null,
    );
  }

  // ---------- menu (side panel) ----------

  function stateText(m: MyReport): string {
    const lang = L();
    if (m.state === 'local') return at('mrLocal', lang);
    if (m.state === 'failed') return at('mrFailed', lang);
    if (m.state === 'sending') return '…';
    if (Date.now() - m.at > 6 * 3600_000) return at('mrExpired', lang);
    return m.status === 'verified' ? at('mrVerified', lang) : at('mrWaiting', lang);
  }

  function myReportsList(lang: Lang): Node[] {
    const items = myReports.list();
    if (!items.length) return [h('p', { class: 'small muted' }, at('myReportsEmpty', lang))];
    return [
      h(
        'ul',
        { class: 'mr-list' },
        ...items.map((m) =>
          h(
            'li',
            { class: `mr mr-${m.state === 'sent' ? (m.status ?? 'unconfirmed') : m.state}` },
            h(
              'p',
              { class: 'ann-top' },
              h('strong', {}, KIND_LABEL[m.kind][lang]),
              m.state === 'sent' && m.status === 'verified'
                ? h('span', { class: 'chip chip-verified' }, '✓ ', at('verified', lang))
                : h('span', { class: 'chip chip-unconfirmed' }, '? ', at('unconfirmed', lang)),
              h('span', { class: 'ann-time' }, when(m.at, lang)),
            ),
            m.text ? h('p', { class: 'ann-body' }, m.text) : null,
            m.photo
              ? h('img', {
                  src: m.photo,
                  alt: at('photoOf', lang),
                  class: 'rcard-img',
                  width: 240,
                  height: 150,
                })
              : null,
            h(
              'p',
              { class: 'ann-src' },
              (m.region ? REGIONS[m.region].name[lang] + ' · ' : '') + stateText(m),
            ),
            m.state === 'failed'
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-secondary btn-sm',
                    onClick: () => void myReports.send(m.id),
                  },
                  at('mrRetry', lang),
                )
              : null,
          ),
        ),
      ),
      h(
        'button',
        { type: 'button', class: 'btn-text', onClick: () => myReports.clear() },
        at('mrClear', lang),
      ),
    ];
  }

  function openMenu(focus: 'mine' | 'ann' = 'mine') {
    const lang = L();
    drawer = openDrawer(at('menuTitle', lang), at('close', lang), () => {
      const l = L();
      const mine = h(
        'section',
        { class: 'drawer-sec', id: 'drawer-mine' },
        h('h3', {}, at('myReports', l)),
        ...myReportsList(l),
      );
      const ann = h(
        'section',
        { class: 'drawer-sec', id: 'drawer-ann' },
        h('h3', {}, sim ? at('annSim', l) : at('announcements', l)),
        ...annList(l),
      );
      const track = h('section', { class: 'drawer-sec' }, h('h3', {}, at('track', l)), trackSlot);
      renderTrack();
      return focus === 'ann' ? [ann, mine, track] : [mine, ann, track];
    });
  }
  myReports.subscribe(() => {
    drawer?.refresh();
    if (!sim) syncMap();
  });

  function legend(lang: Lang) {
    const item = (cls: string, mark: string, text: string) =>
      h('li', {}, h('span', { class: `lg ${cls}`, 'aria-hidden': 'true' }, mark), text);
    return h(
      'details',
      { class: 'legend' },
      h('summary', {}, at('legend', lang)),
      h(
        'ul',
        {},
        item('rb rb-verified', '✓', at('lgVerified', lang)),
        item('rb rb-unconfirmed', '?', at('lgUnconfirmed', lang)),
        item('rb rb-official', '★', at('lgOfficial', lang)),
        item('rb rb-news', 'N', at('lgNews', lang)),
        item('lg-zone', '', at('lgZone', lang)),
        item('spin', '+', at('lgSpot', lang)),
        item('you', '', at('lgYou', lang)),
      ),
    );
  }

  function render() {
    const lang = L();
    const hasFix = !!ctx.fix();
    renderTrack();
    const actions = h(
      'div',
      { class: 'row area-actions' },
      !sim && !hasFix
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-secondary',
              onClick: () => void useLocation(),
              disabled: locating,
            },
            at('useLocation', lang),
          )
        : null,
      sim
        ? null
        : h(
            'button',
            { type: 'button', class: 'btn btn-secondary', onClick: () => void startSim() },
            at('runSim', lang),
          ),
      h(
        'button',
        { type: 'button', class: 'btn btn-primary', onClick: genReport },
        at('genReport', lang),
      ),
    );
    const mainCol: (Node | null)[] = [
      renderSim(lang),
      mapWrap,
      sim ? null : trackSlot,
      renderAsk(lang),
      renderReport(lang),
      legend(lang),
    ];
    const parts: (Node | null)[] = [
      h('h2', { id: 'area-title', class: 'area-title' }, at('areaTitle', lang)),
      regionChips(lang),
      renderBanner(lang),
      actions,
      h(
        'div',
        { class: 'area-grid' },
        h('div', { class: 'area-main' }, ...mainCol.filter((p): p is Node => p !== null)),
        renderAnnouncements(lang),
      ),
    ];
    el.replaceChildren(...parts.filter((p): p is Node => p !== null));
    renderToasts();
  }

  return {
    el,
    show() {
      render();
      if (!sim && !liveTimer) startPolling();
      void ensureMap().then(() => {
        map?.refresh();
        syncMap();
      });
    },
    openMenu() {
      openMenu('mine');
    },
    hide() {
      if (sim && !paused) {
        paused = true;
        clearTimeout(timer);
      }
    },
    rerender() {
      render();
      syncMap();
    },
    /** Called after a new report is added from the Report tab. */
    focusMine(note?: 'sentShared' | 'sentLocal') {
      if (note) sentNote = note;
      const p = youPos();
      if (p) map?.focus(p.lat, p.lng, 15);
      void loadLive();
    },
  };
}
