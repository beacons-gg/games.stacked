/** Great-circle distance in metres (haversine). Good to well under a metre at cache scale. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const METERS_PER_MILE = 1609.344;
export const miles = (n: number) => n * METERS_PER_MILE;

/** The player's choice in the You tab's settings. */
export type DistanceUnit = 'mi' | 'km';

/**
 * A distance in miles (feet up close): "250 ft", "1.4 mi", "3 mi", "12 mi";
 * or in kilometres (metres up close): "250 m", "1.4 km", "4.8 km", "20 km".
 */
export function formatDistance(m: number, unit: DistanceUnit): string {
  if (unit === 'km') {
    const near = tens(m);
    return near < 1000 ? `${near} m` : `${short(m / 1000)} km`;
  }
  const mi = m / METERS_PER_MILE;
  return mi < 0.1 ? `${tens(m * 3.28084)} ft` : `${short(mi)} mi`;
}

/** A speed in metres a second, as "15 mph" or "24 km/h". */
export function formatSpeed(mps: number, unit: DistanceUnit): string {
  return unit === 'km' ? `${Math.round(mps * 3.6)} km/h` : `${Math.round((mps * 3600) / METERS_PER_MILE)} mph`;
}

/** Up close: to the nearest ten. */
const tens = (n: number) => Math.round(n / 10) * 10;
/** One decimal under ten ("1.4"), whole numbers above ("12"). */
const short = (n: number) => (n < 10 ? Number(n.toFixed(1)) : Math.round(n));
