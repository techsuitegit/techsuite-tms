import type { DistanceMatrix } from "./planning-engine";
import { haversineKm } from "./reservation-engine";

export type GeoPoint = { id: string; latitude: number; longitude: number };

/**
 * Stand-in distance adapter. The optimiser only sees `km` and `minutes`.
 * A road-matrix vendor replaces this function; nothing in the engine measures a road.
 */
export function matrixFromPoints(points: GeoPoint[], speedKmh: number): DistanceMatrix & { elements: number } {
  const byId = new Map(points.map((point) => [point.id, point]));
  const cache = new Map<string, number>();
  const km = (fromId: string, toId: string) => {
    if (fromId === toId) return 0;
    const key = fromId < toId ? `${fromId}|${toId}` : `${toId}|${fromId}`;
    const cached = cache.get(key);
    if (cached != null) return cached;
    const from = byId.get(fromId);
    const to = byId.get(toId);
    const value =
      !from || !to ? 0 : haversineKm(from.latitude, from.longitude, to.latitude, to.longitude);
    cache.set(key, value);
    return value;
  };
  return {
    km,
    minutes: (fromId, toId) => (km(fromId, toId) / Math.max(speedKmh, 1)) * 60,
    elements: points.length * points.length,
  };
}

/** Local kilometre offsets so clustering can run in centroid space. */
export function projectKm(latitude: number, longitude: number, originLat: number, originLng: number) {
  const y = (latitude - originLat) * 110.574;
  const x = (longitude - originLng) * 111.32 * Math.cos((originLat * Math.PI) / 180);
  return { x, y };
}
