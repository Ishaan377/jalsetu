/**
 * Approximate map centre lookup for SACHET feed selection, never a district or hazard decision.
 * DataMeet via geoBoundaries / GeoDataViewer, CC BY 2.5 IN. See README for attribution.
 * Rings are stored as flattened [longitude, latitude] pairs in ten-thousandths of a degree.
 */
import borders from '../data/states.json';

function contains(ring: number[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i]!,
      b = ring[i + 1]!,
      c = ring[j]!,
      d = ring[j + 1]!;
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
}

export function stateAt(lat: number, lng: number) {
  const hit = (r: number[]) => contains(r, lng * 10000, lat * 10000);
  for (const [id, polygons] of Object.entries(borders)) {
    if (polygons.some(([outer, ...holes]) => outer && hit(outer) && !holes.some(hit))) return id;
  }
  return null;
}
