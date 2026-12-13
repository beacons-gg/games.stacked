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

/** The player allowed location, but only roughly (a few miles): Android's "Approximate", or iOS with Precise Location off. */
export const isApproximate = (p: Location.LocationPermissionResponse) => p.status === 'granted' && (p.android?.accuracy === 'coarse' || p.ios?.accuracy === 'reduced');

/**
 * One-shot location for the World tab and cache claims. Asks for "while using the
 * app" permission only when called (never at launch, never in the background).
 * Indoors or on a cold GPS a fresh fix can fail, so it tries balanced, then
 * high accuracy, then a recent last-known position. `ask: false` never shows
 * a permission prompt.
 *
 * Client-reported location is a gameplay convenience, not proof of presence.
 */
export async function getPosition({ ask = true } = {}): Promise<PositionResult> {
  const { status } = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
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
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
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
    // Not asking matters even when it's allowed: with only approximate location, Android would offer to make it precise.
    const r = await getPosition({ ask: false });
    return r.ok ? r.position : null;
  } catch {
    return null;
  }
}
