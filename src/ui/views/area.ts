/** One persistent Leaflet host. Panel changes never detach a map that the user is panning. */
import {
  areaAdvice,
  assessArea,
  assignRoutes,
  confirmation,
  dangerZones,
  distanceM,
} from '../../core/area.js';
import type { MapReport, RouteAssignment, SafeSpot } from '../../core/area.js';
import { at } from '../../core/areaText.js';
import { rainUrl, summariseRain } from '../../core/conditions.js';
import type { PublicReport } from '../../core/live.js';
import { REGIONS, REGION_IDS, regionAt } from '../../core/regions.js';
import type { RegionId } from '../../core/regions.js';
import { stateName } from '../../core/states.js';
import type { OfficialAlert } from '../../server/alerts.js';
import { currentDrawer, openDrawer } from '../drawer.js';
import { watchFix } from '../location.js';
import { myReports } from '../myReports.js';
import { KIND_LABEL, legend, markerContent } from './areaPins.js';
import { renderAnnouncements, annList, myReportsList, type Notice } from './areaBulletin.js';
import { renderSim, hud } from './areaPlayback.js';
import type { GeoFix, Lang } from '../../core/types.js';
import { captureFocus, h, restoreFocus } from '../dom.js';
import { icon } from '../icons.js';
import type { AreaMap } from '../areaMap.js';
import { SIM_HOME, SIM_PEOPLE, SIM_SPOTS, SIM_STEPS } from '../sim/flood.js';

export interface AreaContext {
  lang(): Lang;
  openReport(): void;
}
type Point = { lat: number; lng: number };
type FeedState = 'loading' | 'ok' | 'error' | 'off';
type Sent = 'sentShared' | 'sentLocal' | 'sentFailed';
export function createAreaTab(ctx: AreaContext) {
  const L = ctx.lang;
  const el = h('section', { class: 'area', 'aria-labelledby': 'area-title' });
  const mapHost = h('div', { class: 'area-map', id: 'area-map' });
  const overlay = h('div', { class: 'map-overlay' });
  const mapWrap = h('div', { class: 'map-wrap' }, mapHost, overlay);
  const panel = h('div', { class: 'area-panel' });
  el.append(mapWrap, panel);

  let map: AreaMap | null = null;
  let loading: Promise<void> | null = null;
  let mapError = false;
  let visible = false;
  let region: RegionId = 'patna';
  let state: string | null = 'BR';
  let centre = {
    lat: REGIONS.patna.center[0],
    lng: REGIONS.patna.center[1],
    zoom: REGIONS.patna.zoom,
  };
  let fix: GeoFix | null = null;
  let tracking = false,
    following = false,
    trackLost = false;
  let stopWatch: (() => void) | null = null;
  let showReport = false;
  let live: PublicReport[] = [];
  let liveState: FeedState = 'loading';
  let updated = 0,
    waiting = 0;
  let alerts: OfficialAlert[] = [];
  let alertsState: Exclude<FeedState, 'off'> = 'loading';
  let news: MapReport[] = [];
  let newsState: FeedState = 'loading';
  let sentNote: Sent | null = null;
  let rain: number | null | undefined;
  let rainKey = '';
  let weatherTimer: ReturnType<typeof setTimeout> | undefined;
  let liveTimer: ReturnType<typeof setInterval> | undefined;
  let alertTimer: ReturnType<typeof setInterval> | undefined;
  let newsTimer: ReturnType<typeof setInterval> | undefined;
  let revision = 0;
  let stateLookup: ((lat: number, lng: number) => string | null) | undefined;
  let sim = false,
    paused = false;
  let stepIdx = 0;
  let clock = 0;
  let simYou = { ...SIM_HOME };
  let simReports: MapReport[] = [];
  let noticeLog: Notice[] = [];
  let asking = false,
    answered = false;
  let routes: RouteAssignment[] = [];
  let arrived: SafeSpot | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = 0,
    remaining = 0;
  const step = () => SIM_STEPS[stepIdx]!;
  const now = () => (sim ? clock : Date.now());
  const youPos = () => (sim ? simYou : fix);
  const point = () => (sim ? simYou : following && fix ? fix : centre);
  const spots = () => (sim ? SIM_SPOTS : []);
  const activeAlerts = () => alerts.filter((a) => !a.expires || a.expires > Date.now());
  const areaName = (l: Lang) =>
    region === 'india' ? stateName(state, l) : REGIONS[region].name[l];
  const reports = (): MapReport[] =>
    sim
      ? simReports
      : live.map((r) => ({
          ...r,
          text: r.title ?? KIND_LABEL[r.kind],
          origin: 'resident',
          mine: myReports.list().some((m) => m.remoteId === r.id),
        }));

  function syncMap() {
    if (!map) return;
    const all = reports();
    const items = (sim ? all : [...all, ...news]).map((r) => {
      const { status, reporters } = confirmation(r, all);
      return { report: { ...r, reporters }, status };
    });
    mapHost.setAttribute('aria-label', at('mapLabel', L()));
    map.setReports(
      items.filter((i) => sim || i.report.origin === 'news' || i.status === 'verified'),
      (r, status) => markerContent(r, status, L(), now, youPos),
    );
    map.setZones(dangerZones(all));
    map.setSpots(spots(), (s) => s.name[L()]);
    map.setYou(youPos(), at('lgYou', L()), sim ? 0 : fix?.accuracyM);
    map.setRain(sim ? step().rainMm / 36 : 0);
    map.pause(paused && sim);
  }

  async function ensureMap() {
    if (map) return;
    if (loading) return loading;
    mapError = false;
    loading = (async () => {
      try {
        const { openAreaMap } = await import('../areaMap.js');
        map = await openAreaMap(mapHost, at('mapLabel', L()));
        map.focus(centre.lat, centre.lng, centre.zoom);
        map.onView(
          (p, z) => {
            if (!sim && visible) changeView(p, z);
          },
          () => {
            if (!sim) {
              following = false;
              sentNote = null;
              render();
            }
          },
        );
        syncMap();
      } catch {
        mapError = true;
        render();
      } finally {
        loading = null;
      }
    })();
    return loading;
  }

  function changeView(p: Point, z: number) {
    centre = { lat: p.lat, lng: p.lng, zoom: z };
    const next = z < 7 ? 'india' : (regionAt(p.lat, p.lng) ?? 'india');
    const nextState =
      next === 'patna'
        ? 'BR'
        : next === 'udupi'
          ? 'KA'
          : z < 7
            ? null
            : (stateLookup?.(p.lat, p.lng) ?? null);
    if (next === 'india' && z >= 7 && !stateLookup) {
      void import('../../core/stateAt.js')
        .then(({ stateAt }) => {
          stateLookup = stateAt;
          if (!sim && visible) changeView(centre, centre.zoom);
        })
        .catch(() => undefined);
    }
    const changed = region !== next;
    if (changed || state !== nextState) {
      region = next;
      state = nextState;
      alerts = [];
      alertsState = 'loading';
      if (changed) {
        live = [];
        waiting = 0;
        updated = 0;
        liveState = 'loading';
        news = [];
        newsState = 'loading';
        syncMap();
        startPolling();
      } else void loadAlerts();
    }
    scheduleRain();
    render();
  }

  function goTo(p: Point, zoom: number) {
    changeView(p, zoom);
    map?.focus(p.lat, p.lng, zoom);
  }
  function chooseRegion(id: RegionId) {
    following = false;
    showReport = false;
    sentNote = null;
    const r = REGIONS[id];
    goTo({ lat: r.center[0], lng: r.center[1] }, r.zoom);
    panel.scrollTop = 0;
  }

  // Data arriving for a previous region, or while a simulation is running, cannot affect the map.
  async function feed(url: string) {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw res.status;
    return res.json();
  }
  async function loadLive() {
    const id = revision;
    try {
      const data = await feed('/api/reports?region=' + region);
      if (id !== revision) return;
      if (!Array.isArray(data.reports)) throw new Error();
      live = data.reports;
      waiting = data.waiting ?? 0;
      liveState = 'ok';
      updated = Date.now();
      myReports.sync(live);
    } catch (e) {
      if (id !== revision) return;
      liveState = e === 503 || e === 404 ? 'off' : 'error';
      live = [];
      waiting = 0;
    }
    syncMap();
    render();
  }
  async function loadAlerts() {
    const id = revision,
      requested = state;
    try {
      const data = await feed('/api/alerts?region=' + region + (state ? '&state=' + state : ''));
      if (id !== revision || requested !== state) return;
      if (!Array.isArray(data.alerts)) throw new Error();
      alerts = data.alerts;
      alertsState = 'ok';
    } catch {
      if (id !== revision || requested !== state) return;
      alerts = [];
      alertsState = 'error';
    }
    render();
    currentDrawer()?.refresh();
  }
  async function loadNews() {
    const id = revision;
    try {
      const data = await feed('/api/news?region=' + region);
      if (id !== revision) return;
      if (!Array.isArray(data.news)) throw new Error();
      news = data.news;
      newsState = 'ok';
    } catch {
      if (id !== revision) return;
      news = [];
      newsState = 'error';
    }
    syncMap();
    render();
  }
  function scheduleRain(force = false) {
    if (sim || !visible) return;
    const p = point();
    const url = rainUrl(p.lat, p.lng);
    if (!force && rainKey === url) return;
    rainKey = url;
    rain = undefined;
    clearTimeout(weatherTimer);
    weatherTimer = setTimeout(async () => {
      try {
        const data = await feed(url);
        if (rainKey !== url) return;
        rain = summariseRain(data, new Date())?.mm24 ?? null;
      } catch {
        if (rainKey !== url) return;
        rain = null;
      }
      render();
    }, 450);
  }
  function stopPolling() {
    revision++;
    clearInterval(liveTimer);
    clearInterval(alertTimer);
    clearInterval(newsTimer);
    liveTimer = undefined;
    clearTimeout(weatherTimer);
    rainKey = '';
  }
  function startPolling() {
    stopPolling();
    if (sim || !visible) return;
    void loadLive();
    void loadAlerts();
    void loadNews();
    scheduleRain();
    liveTimer = setInterval(() => void loadLive(), 60000);
    alertTimer = setInterval(() => {
      void loadAlerts();
      scheduleRain(true);
    }, 300000);
    newsTimer = setInterval(() => void loadNews(), 1800000);
  }

  function stopTracking() {
    stopWatch?.();
    stopWatch = null;
    tracking = false;
    following = false;
    fix = null;
    syncMap();
    render();
    currentDrawer()?.refresh();
  }
  function recenter() {
    if (!fix) return;
    following = true;
    goTo(fix, 15);
  }
  function startTracking() {
    if (sim) return;
    tracking = true;
    following = true;
    trackLost = false;
    stopWatch = watchFix(
      (f) => {
        if (!tracking) return;
        trackLost = false;
        const first = !fix;
        fix = f;
        if (following) goTo(f, first ? 15 : centre.zoom);
        syncMap();
        render();
        currentDrawer()?.refresh();
      },
      (denied) => {
        if (!tracking) return;
        trackLost = true;
        if (denied) stopTracking();
        else render(); // A later fix can recover a timeout or temporary GPS outage.
      },
    );
    render();
    currentDrawer()?.refresh();
  }
  function trackControls(lang: Lang) {
    return h(
      'div',
      { class: 'gps-controls' },
      tracking && fix
        ? h(
            'button',
            {
              type: 'button',
              id: 'gps-centre',
              class: 'map-tool',
              title: at('recenter', lang),
              'aria-label': at('recenter', lang),
              onClick: recenter,
            },
            icon('locate'),
            '±' + Math.round(fix.accuracyM) + ' m',
          )
        : null,
      h(
        'button',
        {
          type: 'button',
          id: 'gps-follow',
          class: 'map-tool' + (tracking ? ' enabled' : ''),
          'aria-pressed': String(tracking),
          onClick: tracking ? stopTracking : startTracking,
        },
        icon(tracking ? 'stop' : 'locate'),
        at(tracking ? 'trackStop' : 'trackStart', lang),
      ),
    );
  }
  function showRoute() {
    routes = assignRoutes(
      [{ id: 'you', ...simYou }, ...SIM_PEOPLE],
      SIM_SPOTS,
      dangerZones(simReports),
    );
    const mine = routes.find((r) => r.personId === 'you');
    map?.setRoutes(
      mine?.path ?? null,
      routes.filter((r) => r !== mine),
    );
    map?.fitRoutes(routes);
  }
  function answer(kind: 'safe' | 'water' | 'help') {
    if (!sim || !asking) return;
    const labels = {
      safe: { en: 'I am safe for now.', hi: 'मैं अभी सुरक्षित हूँ।' },
      water: { en: 'Water is rising here.', hi: 'यहाँ पानी बढ़ रहा है।' },
      help: { en: 'I need help to leave.', hi: 'मुझे निकलने में मदद चाहिए।' },
    };
    simReports.push({
      id: 'sim-mine',
      ...simYou,
      kind: kind === 'safe' ? 'other' : kind === 'help' ? 'rescue' : 'flood',
      severity: kind === 'help' ? 3 : kind === 'water' ? 2 : 1,
      at: clock,
      origin: 'resident',
      text: labels[kind],
      mine: true,
    });
    asking = false;
    answered = true;
    syncMap();
    render();
  }

  // All playback uses one timer. Pause saves the remaining time and freezes the walk too.
  function schedule() {
    clearTimeout(timer);
    if (!sim || paused || stepIdx === SIM_STEPS.length - 1) return;
    due = performance.now() + remaining;
    timer = setTimeout(() => runStep(stepIdx + 1), remaining);
  }
  function setPause(value: boolean) {
    if (paused === value) return;
    paused = value;
    if (paused) {
      clearTimeout(timer);
      remaining = Math.max(0, due - performance.now());
    } else schedule();
    map?.pause(paused);
    render();
  }
  function runStep(index: number, instant = false) {
    if (!sim || !SIM_STEPS[index]) return;
    clearTimeout(timer);
    map?.cancelWalk();
    stepIdx = index;
    clock = step().clock;
    asking = false;
    for (const a of step().actions) {
      switch (a.type) {
        case 'reports':
          simReports.push(...a.reports);
          break;
        case 'notice':
          noticeLog.unshift({ title: a.title, body: a.body, at: clock, urgent: !!a.urgent });
          break;
        case 'areaReport':
          showReport = true;
          break;
        case 'askReport':
          asking = !answered;
          break;
        case 'focus':
          map?.focus(a.lat, a.lng, a.zoom);
          break;
        case 'routes':
          showRoute();
          break;
        case 'walk': {
          const mine = routes.find((r) => r.personId === 'you');
          if (mine && !instant) map?.walk(mine.path, 9000);
          break;
        }
        case 'arrive': {
          const mine = routes.find((r) => r.personId === 'you');
          arrived = SIM_SPOTS.find((s) => s.id === mine?.spotId) ?? null;
          if (arrived) simYou = { lat: arrived.lat, lng: arrived.lng };
          map?.setRoutes(null, []);
          routes = [];
          map?.focus(simYou.lat, simYou.lng, 14);
          break;
        }
      }
    }
    remaining = step().seconds * 1000;
    if (instant) return;
    syncMap();
    render();
    currentDrawer()?.refresh();
    panel.scrollTop = 0;
    schedule();
  }

  async function startSim() {
    await ensureMap();
    if (!visible || !map) return;
    stopPolling();
    if (tracking) stopTracking();
    sim = true;
    paused = false;
    showReport = false;
    simReports = [];
    simYou = { ...SIM_HOME };
    routes = [];
    noticeLog = [];
    arrived = null;
    answered = false;
    sentNote = null;
    map.setRoutes(null, []);
    runStep(0);
    el.querySelector<HTMLElement>('.sim-panel')?.focus({ preventScroll: true });
  }
  function stopSim() {
    clearTimeout(timer);
    map?.setRoutes(null, []);
    map?.focus(centre.lat, centre.lng, centre.zoom);
    sim = false;
    paused = false;
    asking = false;
    answered = false;
    routes = [];
    noticeLog = [];
    showReport = false;
    arrived = null;
    syncMap();
    startPolling();
    render();
    panel.scrollTop = 0;
    document.getElementById('run-sim')?.focus({ preventScroll: true });
  }
  function skip() {
    for (let i = stepIdx + 1; i < SIM_STEPS.length; i++) runStep(i, i !== SIM_STEPS.length - 1);
  }
  function renderReport(lang: Lang) {
    if (!showReport) return null;
    const p = point(),
      all = reports();
    const r = assessArea(p, all, spots());
    const unavailable =
      !sim && (liveState !== 'ok' || !regionAt(p.lat, p.lng) || (trackLost && following));
    const n = sim ? noticeLog.length : activeAlerts().length;
    const caution = !sim && n > 0 && r.level === 'clear';
    const level = caution ? 'watch' : r.level;
    const name = stateName(state, lang);
    const mine = routes.find((x) => x.personId === 'you');
    const destination = spots().find((s) => s.id === mine?.spotId);
    const heading = unavailable
      ? 'noData'
      : caution
        ? 'levelOfficial'
        : level === 'danger'
          ? 'levelDanger'
          : level === 'watch'
            ? 'levelWatch'
            : 'levelClear';
    return h(
      'section',
      { class: 'area-report', id: 'area-report', tabindex: -1 },
      h('h3', { class: 'area-band area-' + (unavailable ? 'unknown' : level) }, at(heading, lang)),
      arrived
        ? h('p', { class: 'note ok' }, at('arrived', lang, { name: arrived.name[lang] }))
        : null,
      h(
        'ul',
        { class: 'facts' },
        unavailable
          ? h('li', {}, at('partial', lang))
          : h('li', {}, at('nearbyCount', lang, { v: r.verifiedNearby, n: r.nearby.length })),
        r.zoneEdgeM === 0
          ? h('li', {}, at('zoneInside', lang))
          : r.zoneEdgeM !== null && r.zoneDirection
            ? h(
                'li',
                {},
                at('zoneDistance', lang, {
                  km: Math.max(0.1, r.zoneEdgeM / 1000).toFixed(1),
                  dir: r.zoneDirection[lang],
                }),
              )
            : null,
        h(
          'li',
          {},
          !sim && alertsState !== 'ok'
            ? at(alertsState === 'loading' ? 'annLoading' : 'annError', lang)
            : at('alertCount', lang, { n, area: sim ? REGIONS.patna.name[lang] : name }),
        ),
        !sim && n ? h('li', {}, at('alertReason', lang, { area: name })) : null,
        !sim
          ? h(
              'li',
              {},
              rain == null
                ? rain === null
                  ? at('forecastUnavailable', lang)
                  : '…'
                : at('forecast', lang, { mm: rain }),
            )
          : null,
        r.spot && !arrived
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
      mine && destination
        ? h(
            'div',
            { class: 'route-info' },
            h(
              'strong',
              {},
              at('routeLen', lang, {
                km: (mine.lengthM / 1000).toFixed(1),
                name: destination.name[lang],
              }),
            ),
            h('p', { class: 'small muted' }, at('routeNote', lang)),
          )
        : null,
      level === 'danger' && r.spot && !mine && sim
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary',
              onClick: () => {
                showRoute();
                render();
              },
            },
            at('showRoute', lang),
          )
        : null,
      h('h4', {}, at('whatToDo', lang)),
      h('ol', { class: 'steps-list' }, ...areaAdvice(level).map((a) => h('li', {}, a[lang]))),
      !sim ? h('p', { class: 'small muted' }, at('noSpots', lang)) : null,
      level === 'danger'
        ? h('p', { class: 'small' }, h('a', { href: 'tel:112' }, at('helpCall', lang)))
        : null,
      !sim
        ? h(
            'button',
            { type: 'button', class: 'btn btn-primary btn-wide', onClick: ctx.openReport },
            icon('plus'),
            at('newReport', lang),
          )
        : null,
    );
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
            id: 'region-' + id,
            onClick: () => chooseRegion(id),
          },
          REGIONS[id].name[lang],
        ),
      ),
    );
  }

  const bulletin = () => ({ sim, state, noticeLog, alerts: activeAlerts(), alertsState });

  function openMenu(focus: 'mine' | 'ann' = 'mine') {
    const lang = L();
    openDrawer(at('menuTitle', lang), at('close', lang), () => {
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
        ...annList(l, bulletin()),
      );
      const track = h(
        'section',
        { class: 'drawer-sec' },
        h('h3', {}, at('track', l)),
        sim ? h('p', {}, at('simBadge', l)) : trackControls(l),
      );
      return focus === 'ann' ? [ann, mine, track] : [mine, ann, track];
    });
  }
  myReports.subscribe(() => {
    currentDrawer()?.refresh();
    if (!sim) syncMap();
  });

  let helpOpen = false;
  function renderOverview(l: Lang) {
    const name = areaName(l);
    const time = new Date(updated).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
    const pointLabel = following && fix ? at('yourLocation', l) : at('mapPoint', l);
    const p = point();
    const coords = p.lat.toFixed(3) + '° N · ' + p.lng.toFixed(3) + '° E';
    const nearest = live.filter((r) => distanceM(r, p) <= 1000);
    const count = region === 'india' ? nearest.length : live.length;
    const active = liveState === 'ok';
    const alertCount = alertsState === 'ok' ? activeAlerts().length : '–';
    return h(
      'div',
      { class: 'overview' },
      h(
        'div',
        { class: 'overview-top' },
        h('span', { class: 'eyebrow' }, at('areaTitle', l)),
        active ? h('span', { class: 'last-update' }, at('checked', l, { t: time })) : null,
      ),
      h('h2', { id: 'area-title' }, name),
      h('p', { class: 'position-line' }, icon('pin'), pointLabel, ' · ', coords),
      sentNote
        ? h(
            'p',
            { class: 'note ' + (sentNote === 'sentFailed' ? 'warn' : 'ok'), role: 'status' },
            at(sentNote, l),
            ' ',
            h(
              'button',
              { class: 'btn-text', type: 'button', onClick: () => openMenu() },
              at('openReports', l),
            ),
          )
        : null,
      trackLost
        ? h(
            'p',
            { class: 'note warn', role: 'status' },
            at(tracking ? 'trackLost' : 'locDenied', l),
          )
        : null,
      tracking && !fix && !trackLost
        ? h('p', { class: 'note', role: 'status' }, at('locating', l))
        : null,
      !regionAt(p.lat, p.lng) ? h('p', { class: 'note warn' }, at('outsideAll', l)) : null,
      showReport
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn-text',
              id: 'area-back',
              onClick: () => {
                showReport = false;
                render();
                panel.scrollTop = 0;
              },
            },
            icon('back'),
            at('backArea', l),
          )
        : h(
            'div',
            { class: 'snapshot' },
            h(
              'div',
              {},
              h('span', {}, icon('check'), at('reportsLabel', l)),
              h('strong', {}, active ? String(count) : '–'),
            ),
            h(
              'div',
              {},
              h('span', {}, icon('bell'), at('activeAlerts', l)),
              h('strong', {}, alertCount),
            ),
            h(
              'div',
              {},
              h('span', {}, icon('rain'), at('rainNext', l)),
              h(
                'strong',
                {},
                rain == null ? (rain === null ? '–' : '…') : rain,
                h('small', {}, rain != null ? ' ' + at('mm', l) : ''),
              ),
            ),
          ),
      showReport
        ? null
        : h(
            'div',
            { class: 'area-actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-primary',
                id: 'my-area-report',
                onClick: () => {
                  showReport = true;
                  render();
                  panel.scrollTop = 0;
                  document.getElementById('area-report')?.focus({ preventScroll: true });
                },
              },
              icon('report'),
              at('genReport', l),
              icon('arrow'),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn sim-trigger',
                id: 'run-sim',
                onClick: () => void startSim(),
              },
              icon('play'),
              at('runSim', l),
            ),
          ),
      !active
        ? h(
            'p',
            { class: 'small muted feed-status', role: 'status' },
            at(
              liveState === 'loading'
                ? 'liveLoading'
                : liveState === 'off'
                  ? 'liveOff'
                  : 'liveError',
              l,
            ),
          )
        : null,
      waiting > 0 && region !== 'india'
        ? h('p', { class: 'small muted' }, at('liveWaiting', l, { n: waiting }))
        : null,
      showReport && !following ? h('p', { class: 'small muted' }, at('mapReportHint', l)) : null,
    );
  }

  function panelEnd(lang: Lang) {
    const visibleNews =
      region === 'india'
        ? news.filter((r) => centre.zoom < 7 || distanceM(centre, r) < 100000)
        : news;
    return h(
      'div',
      { class: 'panel-end' },
      visibleNews.length
        ? h(
            'section',
            { class: 'mentions' },
            h('h3', {}, at('newsTitle', lang)),
            h('p', { class: 'small muted' }, at('news', lang)),
            ...visibleNews
              .slice(0, 3)
              .map((item) =>
                h(
                  'a',
                  { href: item.link, target: '_blank', rel: 'noopener noreferrer' },
                  item.text[lang],
                  icon('external'),
                ),
              ),
          )
        : newsState === 'error'
          ? h('p', { class: 'small muted' }, at('newsUnavailable', lang))
          : null,
      h(
        'details',
        {
          class: 'report-rules',
          open: helpOpen,
          onToggle: (e: Event) => {
            const details = e.target as HTMLDetailsElement;
            if (details.isConnected) helpOpen = details.open;
          },
        },
        h('summary', {}, at('verifyHelp', lang)),
        h('p', { class: 'small muted' }, at('verifying', lang)),
      ),
      region !== 'patna' ? h('p', { class: 'small muted' }, at('reportTabNote', lang)) : null,
      h(
        'p',
        { class: 'credits' },
        h(
          'a',
          { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener noreferrer' },
          at('sourceWeather', lang),
        ),
        ' · ',
        h(
          'a',
          {
            href: 'https://github.com/Ishaan377/jalsetu#readme',
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          at('sourceLabel', lang),
        ),
      ),
    );
  }

  function render() {
    const lang = L();
    const focus = el.contains(document.activeElement) ? captureFocus() : null;
    el.classList.toggle('simulation', sim);
    el.classList.toggle('paused', sim && paused);
    el.classList.toggle('showing-route', sim && routes.length > 0);
    const controls = h(
      'div',
      { class: 'map-tools' },
      sim ? hud(lang, step()) : regionChips(lang),
      !sim ? trackControls(lang) : null,
    );
    const caption = sim
      ? h(
          'div',
          { class: 'sim-caption', 'aria-live': 'polite' },
          h('strong', {}, step().title[lang]),
          h('p', {}, step().caption[lang]),
        )
      : null;
    const error = mapError
      ? h(
          'div',
          { class: 'map-error', role: 'alert' },
          at('mapUnavailable', lang),
          h(
            'button',
            { type: 'button', class: 'btn', onClick: () => void ensureMap().then(render) },
            at('retry', lang),
          ),
        )
      : null;
    const crosshair =
      !sim && !(fix && following) ? h('span', { class: 'aim', 'aria-hidden': 'true' }) : null;
    const nodes = (...ns: (HTMLElement | null)[]) => ns.filter((n): n is HTMLElement => n !== null);
    const tileAlert = h('span', { class: 'tile-alert', role: 'status' }, at('mapFailed', lang));
    overlay.replaceChildren(
      ...nodes(controls, crosshair, error, caption, legend(lang, sim, !!youPos()), tileAlert),
    );
    const scroll = panel.scrollTop;
    panel.replaceChildren(
      ...nodes(
        caption ? (caption.cloneNode(true) as HTMLElement) : null,
        sim
          ? renderSim(lang, {
              stepIdx,
              paused,
              asking,
              answered,
              showReport,
              noticeLog,
              setPause,
              runStep,
              skip,
              startSim,
              stopSim,
              answer,
            })
          : renderOverview(lang),
        renderReport(lang),
        renderAnnouncements(lang, bulletin(), () => openMenu('ann')),
        sim ? null : panelEnd(lang),
      ),
    );
    panel.scrollTop = scroll;
    restoreFocus(focus);
  }

  return {
    el,
    show() {
      visible = true;
      if (!sim && !navigator.onLine) {
        stopPolling();
        live = [];
        alerts = [];
        news = [];
        waiting = 0;
        updated = 0;
        liveState = alertsState = newsState = 'error';
        rain = null;
      }
      render();
      if (!sim && !liveTimer && navigator.onLine) startPolling();
      void ensureMap().then(() => {
        map?.refresh();
        syncMap();
      });
    },
    hide() {
      visible = false;
      stopPolling();
      if (tracking) stopTracking();
      if (sim && !paused) setPause(true);
    },
    openMenu() {
      openMenu();
    },
    focusMine(p: Point, note: Sent) {
      if (sim) stopSim();
      sentNote = note;
      following = false;
      showReport = false;
      goTo(p, 15);
      panel.scrollTop = 0;
      void loadLive();
    },
  };
}
