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

/** Distances are shown in miles (feet up close): "250 ft", "1.4 mi", "3 mi", "12 mi". */
export function formatDistance(m: number): string {
  const mi = m / METERS_PER_MILE;
  if (mi < 0.1) return `${Math.round((m * 3.28084) / 10) * 10} ft`;
  return `${mi < 10 ? Number(mi.toFixed(1)) : Math.round(mi)} mi`;
}
