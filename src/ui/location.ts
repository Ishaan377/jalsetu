import type { GeoFix } from '../core/types.js';

/** One high-accuracy GPS fix, or null if denied, unavailable or too slow. */
export function getFix(): Promise<GeoFix | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

/** Follows the phone's position until the returned stop function is called. */
export function watchFix(
  onFix: (f: GeoFix) => void,
  onError: (denied: boolean) => void,
): () => void {
  if (!('geolocation' in navigator)) {
    onError(true);
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
    (err) => onError(err.code === err.PERMISSION_DENIED),
    { enableHighAccuracy: true, timeout: 20_000, maximumAge: 5_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
