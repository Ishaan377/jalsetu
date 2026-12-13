import boundary from '../data/patna-boundary.json';
import type { GeoFix, Tri } from './types.js';

const RING = boundary.ring as [number, number][];
/** Fixes less precise than this are not used to decide the district. */
export const MAX_ACCURACY_M = 1000;

/** Ray-casting point-in-polygon test against the simplified Patna district boundary. */
export function isInPatna(lat: number, lng: number): boolean {
  let inside = false;
  for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
    const [xi, yi] = RING[i]!;
    const [xj, yj] = RING[j]!;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The boundary is simplified, so points this close outside it are treated as uncertain. */
export const EDGE_BUFFER_KM = 3;

/** Approximate distance (km) from a point to the boundary line, using a local flat projection. */
export function distanceToBoundaryKm(lat: number, lng: number): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  let best = Infinity;
  for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
    const [x1, y1] = RING[j]!;
    const [x2, y2] = RING[i]!;
    const ax = (x1 - lng) * kx,
      ay = (y1 - lat) * ky,
      bx = (x2 - lng) * kx,
      by = (y2 - lat) * ky;
    const dx = bx - ax,
      dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * District decision from a GPS fix: imprecise fixes and points just outside the simplified
 * line give 'unknown', so nobody near the edge loses Patna contacts.
 */
export function districtFromFix(fix: GeoFix | null): Tri {
  if (!fix || fix.accuracyM > MAX_ACCURACY_M) return 'unknown';
  if (isInPatna(fix.lat, fix.lng)) return 'yes';
  return distanceToBoundaryKm(fix.lat, fix.lng) <= EDGE_BUFFER_KM ? 'unknown' : 'no';
}

const MAPS_SEARCH = 'https://www.google.com/maps/search/?api=1&query=';

/** Google Maps URL (no API key) that drops a pin at the coordinates. */
export function mapsPointUrl(lat: number, lng: number): string {
  return MAPS_SEARCH + encodeURIComponent(`${lat.toFixed(6)},${lng.toFixed(6)}`);
}

/** Google Maps search for a place description, scoped to Patna; kept under the 2,048-char URL limit. */
export function mapsSearchUrl(text: string): string {
  const suffix = ', Patna, Bihar';
  let place = text.trim().replace(/\s+/g, ' ');
  let url = MAPS_SEARCH + encodeURIComponent(place + suffix);
  while (url.length > 2048 && place.length > 0) {
    const chars = Array.from(place); // never split an emoji's surrogate pair
    place = chars
      .slice(0, Math.floor(chars.length * 0.9))
      .join('')
      .trim();
    url = MAPS_SEARCH + encodeURIComponent(place + suffix);
  }
  return url;
}
