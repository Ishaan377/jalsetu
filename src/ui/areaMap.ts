/**
 * The "My area" map: Leaflet + OpenStreetMap for the base map and markers, and a three.js layer
 * on top for the effects (rippling danger zones, the pop when a report lands, rain, and other
 * people moving to safe spots). Loaded only when the tab opens.
 */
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

const zoneVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// Soft red disc with slow rings drifting outwards; calm, never flashing.
const zoneFrag = /* glsl */ `
  uniform float uTime; uniform float uAppear; uniform float uSev;
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0);
    if (r > 1.0) discard;
    float edge = smoothstep(1.0, 0.82, r);
    float rings = 0.5 + 0.5 * sin((r * 5.0 - uTime * 0.35) * 6.2831);
    float wobble = 0.5 + 0.5 * sin(atan(vUv.y - 0.5, vUv.x - 0.5) * 6.0 + uTime * 0.6);
    float a = (0.16 + 0.06 * uSev) * edge + 0.10 * rings * edge * (0.7 + 0.3 * wobble);
    a += 0.22 * smoothstep(0.9, 0.97, r) * smoothstep(1.0, 0.97, r);
    gl_FragColor = vec4(0.78, 0.09, 0.12, a * uAppear);
  }
`;
const pulseFrag = /* glsl */ `
  uniform float uT; uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0);
    float ring = smoothstep(uT - 0.18, uT, r) * smoothstep(uT + 0.04, uT, r);
    gl_FragColor = vec4(uColor, ring * (1.0 - uT) * 0.9);
  }
`;

export async function openAreaMap(host: HTMLElement, ariaLabel: string): Promise<AreaMap> {
  const [{ default: Lf }, THREE] = await Promise.all([
    import('leaflet') as Promise<{ default: L }>,
    import('./three-lite.js'),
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
  // ---------- three.js layer ----------
  const pane = map.createPane('fx');
  pane.style.zIndex = '450';
  pane.style.pointerEvents = 'none';
  let renderer: InstanceType<typeof THREE.WebGLRenderer> | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    renderer = null; // no WebGL: the map still works, just without effects
  }
  const canvas = renderer?.domElement;
  if (canvas) {
    canvas.className = 'fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    pane.append(canvas);
    renderer!.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
  const unitPlane = new THREE.PlaneGeometry(2, 2);

  const zoneMeshes = new Map<
    string,
    {
      mesh: InstanceType<typeof THREE.Mesh>;
      zone: Zone;
      born: number;
      mat: InstanceType<typeof THREE.ShaderMaterial>;
    }
  >();
  const pulses: {
    mesh: InstanceType<typeof THREE.Mesh>;
    at: LatLng;
    born: number;
    mat: InstanceType<typeof THREE.ShaderMaterial>;
  }[] = [];

  // Rain: short streaks in screen space.
  const DROPS = 260;
  const rainPos = new Float32Array(DROPS * 6);
  const rainSeed = new Float32Array(DROPS * 3);
  for (let i = 0; i < DROPS; i++)
    rainSeed.set([Math.random(), Math.random(), 0.6 + Math.random() * 0.8], i * 3);
  const rainGeom = new THREE.BufferGeometry();
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xabddfb, transparent: true, opacity: 0 });
  const rain = new THREE.LineSegments(rainGeom, rainMat);
  scene.add(rain);
  let rainLevel = 0;

  // Other people walking.
  const dotGeom = new THREE.CircleGeometry(5, 20);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x0db4d2 });
  const ringGeom = new THREE.RingGeometry(5, 7, 20);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  let walkers: {
    dot: InstanceType<typeof THREE.Group>;
    path: [number, number][];
    progress: number;
  }[] = [];

  let w = 1,
    hgt = 1;
  function resize() {
    const size = map.getSize();
    w = size.x;
    hgt = size.y;
    if (!renderer) return;
    renderer.setSize(w, hgt, true);
    camera.right = w;
    camera.bottom = hgt;
    camera.updateProjectionMatrix();
  }
  resize();

  const px = (p: LatLng) => map.latLngToContainerPoint([p.lat, p.lng]);
  const metresToPx = (p: LatLng, m: number) => {
    const a = px(p);
    const b = px({ lat: p.lat + m / 110570, lng: p.lng });
    return Math.abs(a.y - b.y);
  };
  function along(path: [number, number][], t: number): LatLng {
    if (path.length === 1) return { lat: path[0]![0], lng: path[0]![1] };
    const seg = Math.min(path.length - 2, Math.floor(t * (path.length - 1)));
    const f = t * (path.length - 1) - seg;
    const a = path[seg]!,
      b = path[seg + 1]!;
    return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f };
  }

  let zooming = false;
  map.on('zoomstart', () => {
    zooming = true;
    if (canvas) canvas.style.opacity = '0';
  });
  map.on('zoomend', () => {
    zooming = false;
    if (canvas) canvas.style.opacity = '1';
  });
  map.on('resize', resize);

  let raf = 0;
  let paused = false;
  let walkFrame = 0;
  let blank = true;
  const observer = new ResizeObserver(() => {
    if (host.clientWidth && host.clientHeight) map.invalidateSize({ pan: false });
  });
  observer.observe(host);
  const t0 = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (!renderer || document.hidden || zooming || !host.isConnected) return;
    if (!zoneMeshes.size && !pulses.length && !rainLevel && !walkers.length) {
      if (!blank) renderer.clear();
      blank = true;
      return;
    }
    blank = false;
    const still = reduced() || paused;
    const time = still ? 2 : (now - t0) / 1000;
    Lf.DomUtil.setPosition(canvas!, map.containerPointToLayerPoint([0, 0]));
    for (const { mesh, zone, born, mat } of zoneMeshes.values()) {
      const c = px(zone);
      const r = metresToPx(zone, zone.radiusM);
      const appear = still ? 1 : Math.min(1, (now - born) / 1200);
      const eased = 1 - Math.pow(1 - appear, 3);
      mesh.position.set(c.x, c.y, 0);
      mesh.scale.set(r * (0.6 + 0.4 * eased), r * (0.6 + 0.4 * eased), 1);
      mat.uniforms.uTime!.value = time;
      mat.uniforms.uAppear!.value = eased;
    }
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i]!;
      const t = (now - p.born) / 1400;
      if (t >= 1 || still) {
        scene.remove(p.mesh);
        p.mat.dispose();
        pulses.splice(i, 1);
        continue;
      }
      const c = px(p.at);
      p.mesh.position.set(c.x, c.y, 1);
      p.mesh.scale.set(46, 46, 1);
      p.mat.uniforms.uT!.value = t;
    }
    // rain
    const level = still ? 0 : rainLevel;
    rainMat.opacity = 0.35 * level;
    rain.visible = level > 0.01;
    if (rain.visible) {
      const count = Math.floor(DROPS * level);
      for (let i = 0; i < DROPS; i++) {
        const sx = rainSeed[i * 3]!,
          sy = rainSeed[i * 3 + 1]!,
          sp = rainSeed[i * 3 + 2]!;
        const y = ((sy * hgt + time * 420 * sp) % (hgt + 40)) - 20;
        const x = (sx * (w + 60) - 30 + y * 0.18) % (w + 60);
        const len = i < count ? 12 * sp : 0;
        rainPos.set([x, y, 2, x - len * 0.18, y - len, 2], i * 6);
      }
      rainGeom.attributes.position!.needsUpdate = true;
    }
    for (const wk of walkers) {
      const p = px(along(wk.path, wk.progress));
      wk.dot.position.set(p.x, p.y, 3);
    }
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  function pulse(at: LatLng, color: number) {
    if (!renderer || reduced()) return;
    const mat = new THREE.ShaderMaterial({
      vertexShader: zoneVert,
      fragmentShader: pulseFrag,
      uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      transparent: true,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(unitPlane, mat);
    scene.add(mesh);
    pulses.push({ mesh, at, born: performance.now(), mat });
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
      paused = value;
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
        if (!have)
          pulse(
            report,
            report.origin === 'official' ? 0x0a5470 : report.severity === 3 ? 0xc8102e : 0xa8480a,
          );
        else if (status === 'verified') pulse(report, 0x1e6a3b);
        if (wasOpen) m.openPopup();
      }
      for (const [id, { marker }] of markers)
        if (!seen.has(id)) {
          reportLayer.removeLayer(marker);
          markers.delete(id);
        }
    },
    setZones(zones) {
      const ids = new Set(zones.map((z) => z.id));
      // A zone that grew keeps its mesh: match by shared reports.
      for (const [id, entry] of zoneMeshes) {
        if (ids.has(id)) continue;
        const next = zones.find(
          (z) => z.reportIds.some((r) => entry.zone.reportIds.includes(r)) && !zoneMeshes.has(z.id),
        );
        zoneMeshes.delete(id);
        if (next) {
          entry.zone = next;
          zoneMeshes.set(next.id, entry);
        } else {
          scene.remove(entry.mesh);
          entry.mat.dispose();
        }
      }
      for (const z of zones) {
        const have = zoneMeshes.get(z.id);
        if (have) {
          have.zone = z;
          have.mat.uniforms.uSev!.value = z.severity / 3;
          continue;
        }
        const mat = new THREE.ShaderMaterial({
          vertexShader: zoneVert,
          fragmentShader: zoneFrag,
          uniforms: { uTime: { value: 0 }, uAppear: { value: 0 }, uSev: { value: z.severity / 3 } },
          transparent: true,
          depthTest: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(unitPlane, mat);
        mesh.renderOrder = -1;
        scene.add(mesh);
        zoneMeshes.set(z.id, { mesh, zone: z, born: performance.now(), mat });
      }
      if (!renderer) {
        // Without WebGL, draw plain circles so the zones are still visible.
        routeLayer.eachLayer(
          (l) => (l as LeafletNS.Path & { _zone?: boolean })._zone && routeLayer.removeLayer(l),
        );
        for (const z of zones) {
          const c = Lf.circle([z.lat, z.lng], {
            radius: z.radiusM,
            color: '#a3131c',
            weight: 1,
            fillOpacity: 0.18,
          }) as LeafletNS.Circle & { _zone?: boolean };
          c._zone = true;
          c.addTo(routeLayer);
        }
      }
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
      } else if (!walkFrame) you.setLatLng([p.lat, p.lng]);
      you.getElement()?.setAttribute('title', label);
    },
    setRoutes(mine, others) {
      api.cancelWalk();
      routeLayer.eachLayer((l) => !(l as { _zone?: boolean })._zone && routeLayer.removeLayer(l));
      for (const o of others)
        Lf.polyline(o.path, {
          color: '#7ce6ff',
          weight: 3.5,
          opacity: 0.94,
          dashArray: '2 8',
          interactive: false,
        }).addTo(routeLayer);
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
      for (const wk of walkers) scene.remove(wk.dot);
      walkers = others.map((o) => {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(ringGeom, ringMat), new THREE.Mesh(dotGeom, dotMat));
        scene.add(g);
        return { dot: g, path: o.path, progress: 0 };
      });
    },
    cancelWalk() {
      cancelAnimationFrame(walkFrame);
      walkFrame = 0;
    },
    walk(mine, ms) {
      api.cancelWalk();
      let elapsed = 0,
        last = performance.now();
      const step = (now: number) => {
        if (!paused && !document.hidden) elapsed += now - last;
        last = now;
        const t = reduced() ? 1 : Math.min(1, elapsed / ms);
        walkers.forEach((wk, i) => {
          wk.progress = Math.min(1, t * (1 + ((i * 37) % 10) / 45));
        });
        you?.setLatLng(along(mine, t));
        walkFrame = t < 1 ? requestAnimationFrame(step) : 0;
      };
      walkFrame = requestAnimationFrame(step);
    },
    setRain(level) {
      rainLevel = level;
    },
    focus(lat, lng, zoom) {
      map.stop().setView([lat, lng], zoom, { animate: false });
    },
    fitRoutes(routes) {
      const points = routes.flatMap((route) => route.path);
      if (points.length)
        map.fitBounds(Lf.latLngBounds(points), {
          paddingTopLeft: [48, host.clientHeight < 350 ? 65 : 115],
          paddingBottomRight: [40, host.clientHeight < 350 ? 75 : 165],
          animate: false,
          maxZoom: 14,
        });
    },
    refresh() {
      map.invalidateSize();
      resize();
    },
    destroy() {
      observer.disconnect();
      api.cancelWalk();
      cancelAnimationFrame(raf);
      renderer?.dispose();
      map.remove();
    },
  };
  return api;
}
