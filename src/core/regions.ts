/** The places the live map covers, each as a simple box (no JSON import, so it runs on the server). */
import type { Bi } from './types.js';

export type RegionId = 'patna' | 'udupi';

export interface Region {
  id: RegionId;
  name: Bi;
  center: [number, number];
  zoom: number;
  /** [south, west, north, east] */
  bbox: [number, number, number, number];
  /** Words that tie an official alert to this region. */
  keywords: string[];
}

export const REGIONS: Record<RegionId, Region> = {
  patna: {
    id: 'patna',
    name: { en: 'Patna', hi: 'पटना' },
    center: [25.5941, 85.1376],
    zoom: 11,
    bbox: [25.2, 84.65, 25.75, 86.05],
    keywords: ['patna', 'पटना', 'danapur', 'दानापुर', 'bihar', 'बिहार'],
  },
  udupi: {
    id: 'udupi',
    name: { en: 'Udupi and Manipal', hi: 'उडुपी और मणिपाल' },
    center: [13.3409, 74.7681],
    zoom: 12,
    bbox: [12.95, 74.55, 13.95, 75.2],
    keywords: ['udupi', 'ಉಡುಪಿ', 'manipal', 'ಮಣಿಪಾಲ', 'kundapura', 'karkala'],
  },
};

export const REGION_IDS = Object.keys(REGIONS) as RegionId[];

export function inBox(r: Region, lat: number, lng: number) {
  const [s, w, n, e] = r.bbox;
  return lat >= s && lat <= n && lng >= w && lng <= e;
}

/** The region a point falls in, or null when it is outside every covered area. */
export function regionAt(lat: number, lng: number): RegionId | null {
  if (inBox(REGIONS.patna, lat, lng)) return 'patna';
  if (inBox(REGIONS.udupi, lat, lng)) return 'udupi';
  return null;
}

export function isRegionId(v: unknown): v is RegionId {
  return typeof v === 'string' && (REGION_IDS as string[]).includes(v);
}
