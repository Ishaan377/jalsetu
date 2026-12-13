/**
 * The "My area" map: Leaflet + OpenStreetMap for the base map and markers, and a three.js layer
 * on top for the effects (rippling danger zones, the pop when a report lands, rain, and other
 * people moving to safe spots). Loaded only when the tab opens.
 */
import type { createEffects as EffectsFactory } from './areaEffects.js';
import type * as LeafletNS from 'leaflet';
import type { MapReport, RouteAssignment, SafeSpot, Status, Zone } from '../core/area.js';

type L = typeof LeafletNS;
type LatLng = { lat: number; lng: number };

export interface MarkerContent {
  /** Small badge inside the marker. */
  badge: HTMLElement;
  /** The description card shown on hover, focus or tap. */
  card: () => HTMLElement;
  label: string;
}

export interface AreaMap {
  setReports(
    items: { report: MapReport; status: Status }[],
    content: (r: MapReport, s: Status) => MarkerContent,
  ): void;
  setZones(zones: Zone[]): void;
  setSpots(spots: SafeSpot[], label: (s: SafeSpot) => string): void;
  setYou(p: LatLng | null, label: string, accuracy?: number): void;
  onView(moved: (p: LatLng, zoom: number) => void, dragged: () => void): void;
  pause(value: boolean): void;
  setRoutes(mine: [number, number][] | null, others: RouteAssignment[]): void;
  walk(mine: [number, number][], ms: number): void;
  cancelWalk(): void;
  setRain(level: number): void;
  focus(lat: number, lng: number, zoom: number): void;
  fitRoutes(routes: RouteAssignment[]): void;
  refresh(): void;
  destroy(): void;
}

const PATNA = { lat: 25.5941, lng: 85.1376 };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function openAreaMap(host: HTMLElement, ariaLabel: string): Promise<AreaMap> {
  const [{ default: Lf }] = await Promise.all([
    import('leaflet') as Promise<{ default: L }>,
    import('leaflet/dist/leaflet.css'),
  ]);
  host.setAttribute('aria-label', ariaLabel);
  host.setAttribute('role', 'region');
  const map = Lf.map(host, {
    zoomControl: false,
    minZoom: 4,
    maxBounds: [
      [1, 58],
      [42, 107],
    ],
    maxBoundsViscosity: 0.8,
    attributionControl: true,
    preferCanvas: false,
  }).setView([PATNA.lat, PATNA.lng], 12);
  Lf.control.zoom({ position: 'topleft' }).addTo(map);
  map.attributionControl.setPrefix(false);
  const base = Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    referrerPolicy: 'strict-origin-when-cross-origin',
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  base.on('load', () => {
    host.classList.toggle('tiles-missing', !host.querySelector('.leaflet-tile-loaded'));
  });
  // Keep the map usable on a slow connection or a device without WebGL.
  const staticZones = Lf.layerGroup().addTo(map);
  let effects: ReturnType<typeof EffectsFactory> | undefined;
  let started = false;
  let destroyed = false;
  let zones: Zone[] = [];
  let rain = 0;
  let neighbours: RouteAssignment[] = [];
  let paused = false;
  let walkFrame = 0;
  let resumeWalk: (() => void) | undefined;
  const observer = new ResizeObserver(() => {
    if (host.clientWidth && host.clientHeight) map.invalidateSize({ pan: false });
  });
  observer.observe(host);

  async function loadEffects() {
    if (started || reduced() || destroyed) return;
    started = true;
    try {
      const { createEffects } = await import('./areaEffects.js');
      if (destroyed || !(rain || zones.length || neighbours.length)) {
        started = false;
        return;
      }
      effects = createEffects(host, map, Lf, along);
      effects.pause(paused);
      effects.setZones(zones);
      effects.setRain(rain);
      effects.setRoutes(neighbours);
      staticZones.clearLayers();
    } catch {
      // Keep the Leaflet zones when the optional chunk or WebGL is unavailable.
      effects?.destroy();
      effects = undefined;
    }
  }

  function along(path: [number, number][], t: number): LatLng {
    if (path.length === 1) return { lat: path[0]![0], lng: path[0]![1] };
    const seg = Math.min(path.length - 2, Math.floor(t * (path.length - 1)));
    const f = t * (path.length - 1) - seg;
    const a = path[seg]!,
      b = path[seg + 1]!;
    return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f };
  }

  // ---------- Leaflet layers ----------
  const reportLayer = Lf.layerGroup().addTo(map);
  const markers = new Map<string, { marker: LeafletNS.Marker; status: Status }>();
  const spotLayer = Lf.layerGroup().addTo(map);
  const routeLayer = Lf.layerGroup().addTo(map);
  let you: LeafletNS.Marker | null = null;
  let accuracyRing: LeafletNS.Circle | null = null;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function makeMarker(r: MapReport, s: Status, c: MarkerContent, isNew: boolean) {
    const el = document.createElement('div');
    el.className = `rpin rpin-${r.origin} rpin-${s}${r.mine ? ' rpin-mine' : ''}${isNew && !reduced() ? ' rpin-pop' : ''}`;
    el.append(c.badge);
    const icon = Lf.divIcon({
      className: 'rpin-wrap',
      html: el,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
    const m = Lf.marker([r.lat, r.lng], {
      icon,
      keyboard: true,
      title: c.label,
      alt: c.label,
      riseOnHover: true,
    });
    m.bindPopup(() => c.card(), {
      className: 'rcard-pop',
      maxWidth: Math.min(270, Math.max(205, host.clientWidth - 84)),
      minWidth: 220,
      autoPanPaddingTopLeft: [16, 50],
      autoPanPaddingBottomRight: [16, 60],
      // Panning under a hovering pointer makes the card flicker open and shut.
      autoPan: !fine,
    });
    if (fine) {
      // Hover card: open on enter, close shortly after the pointer leaves both pin and card.
      let closeTimer: ReturnType<typeof setTimeout> | undefined;
      const keep = () => clearTimeout(closeTimer);
      const leave = () => {
        keep();
        closeTimer = setTimeout(() => m.closePopup(), 180);
      };
      m.on('mouseover', () => {
        keep();
        if (!m.isPopupOpen()) m.openPopup();
      });
      m.on('mouseout', leave);
      m.on('popupopen', (e: LeafletNS.PopupEvent) => {
        const pel = e.popup.getElement();
        pel?.addEventListener('mouseenter', keep);
        pel?.addEventListener('mouseleave', leave);
      });
      m.on('popupclose', keep);
    }
    m.on('keypress', (e: LeafletNS.LeafletKeyboardEvent) => {
      if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') m.openPopup();
    });
    return m;
  }

  const api: AreaMap = {
    onView(moved, dragged) {
      map.on('dragstart', dragged);
      map.on('moveend', () => moved(map.getCenter(), map.getZoom()));
    },
    pause(value) {
      if (paused === value) return;
      paused = value;
      if (paused) cancelAnimationFrame(walkFrame);
      else resumeWalk?.();
      effects?.pause(paused);
    },
    setReports(items, content) {
      const seen = new Set<string>();
      for (const { report, status } of items) {
        seen.add(report.id);
        const have = markers.get(report.id);
        if (have && have.status === status) {
          const next = content(report, status);
          const el = have.marker.getElement();
          el?.setAttribute('title', next.label);
          el?.setAttribute('aria-label', next.label);
          have.marker.getPopup()?.setContent(() => next.card());
          continue;
        }
        const wasOpen = have?.marker.isPopupOpen();
        if (have) reportLayer.removeLayer(have.marker);
        const m = makeMarker(report, status, content(report, status), !have);
        m.addTo(reportLayer);
        m.getElement()?.setAttribute('aria-label', m.options.title!);
        markers.set(report.id, { marker: m, status });
        if (!have) {
          effects?.pulse(
            report,
            report.origin === 'official' ? 0x0a5470 : report.severity === 3 ? 0xc8102e : 0xa8480a,
          );
        } else if (status === 'verified') effects?.pulse(report, 0x1e6a3b);
        if (wasOpen) m.openPopup();
      }
      for (const [id, { marker }] of markers) {
        if (!seen.has(id)) {
          reportLayer.removeLayer(marker);
          markers.delete(id);
        }
      }
    },
    setZones(next) {
      zones = next;
      if (effects) {
        effects.setZones(zones);
        return;
      }
      staticZones.clearLayers();
      for (const z of zones) {
        Lf.circle([z.lat, z.lng], {
          className: 'static-zone',
          radius: z.radiusM,
          color: '#a3131c',
          weight: 1.5,
          fillOpacity: 0.25,
          interactive: false,
        }).addTo(staticZones);
      }
      if (zones.length) void loadEffects();
    },
    setSpots(spots, label) {
      spotLayer.clearLayers();
      for (const s of spots) {
        const el = document.createElement('div');
        el.className = 'spin';
        el.textContent = '+';
        const icon = Lf.divIcon({
          className: 'spin-wrap',
          html: el,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        const m = Lf.marker([s.lat, s.lng], {
          icon,
          keyboard: true,
          title: label(s),
          alt: label(s),
        });
        m.bindTooltip(label(s), { direction: 'top', offset: [0, -14] });
        m.addTo(spotLayer);
      }
    },
    setYou(p, label, accuracy = 0) {
      if (!p || !accuracy) {
        accuracyRing?.remove();
        accuracyRing = null;
      } else if (accuracyRing) {
        accuracyRing.setLatLng(p).setRadius(accuracy);
      } else {
        accuracyRing = Lf.circle(p, {
          className: 'gps-accuracy',
          radius: accuracy,
          weight: 1.5,
          color: '#1660ae',
          fillOpacity: 0.13,
          interactive: false,
        }).addTo(map);
      }
      if (!p) {
        you?.remove();
        you = null;
        return;
      }
      if (!you) {
        const el = document.createElement('div');
        el.className = 'you';
        const icon = Lf.divIcon({
          className: 'you-wrap',
          html: el,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        you = Lf.marker([p.lat, p.lng], {
          icon,
          keyboard: false,
          interactive: false,
          title: label,
          alt: label,
          zIndexOffset: 1000,
        }).addTo(map);
      } else if (!resumeWalk) you.setLatLng([p.lat, p.lng]);
      you.getElement()?.setAttribute('title', label);
    },
    setRoutes(mine, others) {
      api.cancelWalk();
      // Keep close-together incident pins from covering the example path at route zoom.
      if (mine) reportLayer.remove();
      else reportLayer.addTo(map);
      routeLayer.clearLayers();
      for (const o of others) {
        Lf.polyline(o.path, {
          color: '#7ce6ff',
          weight: 3.5,
          opacity: 0.94,
          dashArray: '2 8',
          interactive: false,
        }).addTo(routeLayer);
      }
      if (mine) {
        Lf.polyline(mine, { color: '#ffffff', weight: 9, opacity: 0.9, interactive: false }).addTo(
          routeLayer,
        );
        Lf.polyline(mine, {
          color: '#1e6a3b',
          weight: 5,
          opacity: 1,
          className: 'route-mine',
          interactive: false,
        }).addTo(routeLayer);
      }
      neighbours = others;
      effects?.setRoutes(others);
      if (others.length) void loadEffects();
    },
    cancelWalk() {
      cancelAnimationFrame(walkFrame);
      walkFrame = 0;
      resumeWalk = undefined;
    },
    walk(mine, ms) {
      api.cancelWalk();
      let elapsed = 0,
        last = performance.now();
      const step = (now: number) => {
        if (!document.hidden) elapsed += Math.min(100, now - last);
        last = now;
        const t = reduced() ? 1 : Math.min(1, elapsed / ms);
        effects?.advance(t);
        you?.setLatLng(along(mine, t));
        if (t < 1) walkFrame = requestAnimationFrame(step);
        else api.cancelWalk();
      };
      resumeWalk = () => {
        last = performance.now();
        walkFrame = requestAnimationFrame(step);
      };
      if (!paused) resumeWalk();
    },
    setRain(level) {
      rain = level;
      effects?.setRain(level);
      if (level) void loadEffects();
    },
    focus(lat, lng, zoom) {
      map.stop().setView([lat, lng], zoom, { animate: false });
    },
    fitRoutes(routes) {
      const points = routes.flatMap((route) => route.path);
      if (points.length) {
        map.fitBounds(Lf.latLngBounds(points), {
          paddingTopLeft: [44, host.clientHeight < 350 ? 80 : host.clientWidth < 850 ? 119 : 166],
          paddingBottomRight: [
            40,
            host.clientHeight < 350 ? 75 : host.clientWidth < 850 ? 145 : 215,
          ],
          animate: false,
          maxZoom: 14,
        });
      }
    },
    refresh() {
      map.invalidateSize();
      effects?.refresh();
    },
    destroy() {
      observer.disconnect();
      api.cancelWalk();
      destroyed = true;
      effects?.destroy();
      map.remove();
    },
  };
  return api;
}
