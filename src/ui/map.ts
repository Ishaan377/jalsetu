import type { GeoFix } from '../core/types.js';

const PATNA = { lat: 25.5941, lng: 85.1376 };

export interface PinMap {
  setFix(fix: GeoFix): void;
  refresh(): void;
  destroy(): void;
}

/** Lazily load Leaflet + OpenStreetMap tiles and show a draggable pin. Loaded only when needed. */
export async function openMap(
  host: HTMLElement,
  fix: GeoFix | null,
  onMove: (fix: GeoFix) => void,
  label: string,
): Promise<PinMap> {
  const [{ default: L }] = await Promise.all([
    import('leaflet'),
    import('leaflet/dist/leaflet.css'),
  ]);
  const start = fix ?? { ...PATNA, accuracyM: 5000 };
  const map = L.map(host, { zoomControl: true, attributionControl: true }).setView(
    [start.lat, start.lng],
    fix ? 16 : 11,
  );
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const icon = L.divIcon({ className: 'pin', html: '', iconSize: [28, 28], iconAnchor: [14, 28] });
  const marker = L.marker([start.lat, start.lng], {
    draggable: true,
    icon,
    keyboard: true,
    title: label,
    alt: label,
  }).addTo(map);
  const circle = L.circle([start.lat, start.lng], {
    radius: fix?.accuracyM ?? 0,
    weight: 1,
    fillOpacity: 0.08,
  }).addTo(map);
  marker.on('dragend', () => {
    const p = marker.getLatLng();
    circle.setLatLng(p).setRadius(0);
    onMove({ lat: p.lat, lng: p.lng, accuracyM: 10 });
  });
  return {
    setFix(f) {
      marker.setLatLng([f.lat, f.lng]);
      circle.setLatLng([f.lat, f.lng]).setRadius(f.accuracyM);
      map.setView([f.lat, f.lng], 16);
    },
    refresh() {
      map.invalidateSize();
    },
    destroy() {
      map.remove();
    },
  };
}
