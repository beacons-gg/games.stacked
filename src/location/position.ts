import * as Location from 'expo-location';

export interface Position {
  lat: number;
  lng: number;
  /** Metres; null when unknown. */
  accuracy: number | null;
  /** How the fix was obtained, so the UI can be honest about it. */
  source: 'current' | 'last-known';
}

export type PositionResult =
  | { ok: true; position: Position }
  | { ok: false; reason: 'denied' | 'services-off' | 'unavailable'; message: string };

/**
 * One-shot location for Discover and cache claims. Asks for "while using the
 * app" permission only when called (never at launch, never in the background).
 * Indoors or on a cold GPS a fresh fix can fail, so it tries balanced, then
 * high accuracy, then a recent last-known position.
 *
 * Client-reported location is a gameplay convenience, not proof of presence.
 */
export async function getPosition(maxLastKnownAgeMs = 5 * 60_000): Promise<PositionResult> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return { ok: false, reason: 'denied', message: 'Location permission was not granted.' };
  if (!(await Location.hasServicesEnabledAsync()))
    return { ok: false, reason: 'services-off', message: 'Location services are turned off.' };

  const toPosition = (p: Location.LocationObject, source: Position['source']): Position => ({
    lat: p.coords.latitude,
    lng: p.coords.longitude,
    accuracy: p.coords.accuracy ?? null,
    source,
  });

  for (const accuracy of [Location.Accuracy.Balanced, Location.Accuracy.High]) {
    try {
      return { ok: true, position: toPosition(await Location.getCurrentPositionAsync({ accuracy }), 'current') };
    } catch {
      // try the next strategy
    }
  }
  const last = await Location.getLastKnownPositionAsync({ maxAge: maxLastKnownAgeMs }).catch(() => null);
  if (last) return { ok: true, position: toPosition(last, 'last-known') };
  return { ok: false, reason: 'unavailable', message: "Couldn't get a location fix. Try again outdoors." };
}

/**
 * The position, but only if location is already allowed: never shows a
 * permission prompt. For screens that can skip a "find me" tap when the
 * player said yes before.
 */
export async function getPositionIfAllowed(): Promise<Position | null> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const r = await getPosition();
    return r.ok ? r.position : null;
  } catch {
    return null;
  }
}
