/** Optional WebGL effects. The base map and static zones work before this chunk loads. */
import type * as Leaflet from 'leaflet';
import type { Zone, RouteAssignment } from '../core/area.js';
import * as THREE from './three-lite.js';

type LatLng = { lat: number; lng: number };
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
    float edge = 1.0 - smoothstep(0.82, 1.0, r);
    float rings = 0.5 + 0.5 * sin((r * 5.0 - uTime * 0.35) * 6.2831);
    float wobble = 0.5 + 0.5 * sin(atan(vUv.y - 0.5, vUv.x - 0.5) * 6.0 + uTime * 0.6);
    float a = (0.16 + 0.06 * uSev) * edge + 0.10 * rings * edge * (0.7 + 0.3 * wobble);
    a += 0.22 * smoothstep(0.9, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
    gl_FragColor = vec4(0.78, 0.09, 0.12, a * uAppear);
  }
`;
const pulseFrag = /* glsl */ `
  uniform float uT; uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0);
    float ring = smoothstep(uT - 0.18, uT, r) * (1.0 - smoothstep(uT, uT + 0.04, r));
    gl_FragColor = vec4(uColor, ring * (1.0 - uT) * 0.9);
  }
`;

export function createEffects(
  host: HTMLElement,
  map: Leaflet.Map,
  Lf: typeof Leaflet,
  along: (path: [number, number][], t: number) => LatLng,
) {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const pane = map.createPane('fx');
  pane.style.zIndex = '450';
  pane.style.pointerEvents = 'none';
  const canvas = renderer.domElement;
  canvas.className = 'fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  pane.append(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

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
  for (let i = 0; i < DROPS; i++) {
    rainSeed.set([Math.random(), Math.random(), 0.6 + Math.random() * 0.8], i * 3);
  }
  const rainGeom = new THREE.BufferGeometry();
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xabddfb, transparent: true, opacity: 0 });
  const rain = new THREE.LineSegments(rainGeom, rainMat);
  scene.add(rain);
  let rainLevel = 0;

  // Other people walking.
  const dotGeom = new THREE.CircleGeometry(5, 20);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x0db4d2, side: THREE.DoubleSide });
  const ringGeom = new THREE.RingGeometry(5, 7, 20);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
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

    renderer.setSize(w, hgt, true);
    camera.right = w;
    camera.bottom = hgt;
    camera.updateProjectionMatrix();
  }

  const px = (p: LatLng) => map.latLngToContainerPoint([p.lat, p.lng]);
  const metresToPx = (p: LatLng, m: number) => {
    const a = px(p);
    const b = px({ lat: p.lat + m / 110570, lng: p.lng });
    return Math.abs(a.y - b.y);
  };

  let zooming = false;
  map.on('zoomstart', () => {
    zooming = true;
    canvas.style.opacity = '0';
  });
  map.on('zoomend', () => {
    zooming = false;
    canvas.style.opacity = '1';
    requestFrame();
  });

  let raf = 0;
  let paused = false;

  let blank = true;
  function requestFrame() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function resizeAndDraw() {
    resize();
    requestFrame();
  }
  map.on('resize', resizeAndDraw);
  map.on('move', requestFrame);
  document.addEventListener('visibilitychange', requestFrame);
  resize();
  const t0 = performance.now();
  function frame(now: number) {
    raf = 0;
    if (document.hidden || zooming || !host.isConnected || !host.clientWidth) return;
    if (!zoneMeshes.size && !pulses.length && !rainLevel && !walkers.length) {
      if (!blank) renderer.clear();
      blank = true;
      return;
    }
    blank = false;
    const still = reduced() || paused;
    const time = still ? 2 : (now - t0) / 1000;
    Lf.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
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
    if (!still) requestFrame();
  }

  function pulse(at: LatLng, color: number) {
    if (paused || reduced()) return;
    requestFrame();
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

  return {
    pulse,
    refresh: resizeAndDraw,
    pause(value: boolean) {
      paused = value;
      requestFrame();
    },
    setRain(level: number) {
      rainLevel = level;
      requestFrame();
    },
    setRoutes(others: RouteAssignment[]) {
      for (const wk of walkers) scene.remove(wk.dot);
      walkers = others.map((o) => {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(ringGeom, ringMat), new THREE.Mesh(dotGeom, dotMat));
        scene.add(g);
        return { dot: g, path: o.path, progress: 0 };
      });
      requestFrame();
    },

    advance(t: number) {
      walkers.forEach((wk, i) => {
        wk.progress = Math.min(1, t * (1 + ((i * 37) % 10) / 45));
      });

      requestFrame();
    },
    setZones(zones: Zone[]) {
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

      requestFrame();
    },
    destroy() {
      document.removeEventListener('visibilitychange', requestFrame);
      cancelAnimationFrame(raf);
      for (const entry of zoneMeshes.values()) entry.mat.dispose();
      for (const p of pulses) p.mat.dispose();
      for (const resource of [unitPlane, rainGeom, rainMat, dotGeom, dotMat, ringGeom, ringMat]) {
        resource.dispose();
      }
      renderer.dispose();
    },
  };
}
