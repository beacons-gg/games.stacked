/**
 * Where the shared world lives. Never hardcode a server in game logic or UI:
 * everything reads it from here, and here reads it from build-time env
 * (EXPO_PUBLIC_* values are baked into the bundle when it is built).
 *
 *   EXPO_PUBLIC_BEACON_SERVERS="https://beacon.example.org"      (comma-separate several)
 *   EXPO_PUBLIC_STACKED_CHALLENGE_HOST="beacon.example.org"      (optional; defaults to the first server's host)
 *   EXPO_PUBLIC_STACKED_TRUSTED_MINTERS="did:key:…"              (optional; the reward minter DID)
 *
 * For EAS builds and updates these are EAS environment variables (`eas env:set`;
 * eas.json build env would not reach `eas update`). Locally, unset values fall
 * back to the Docker server on localhost:3001.
 */
import { MAP_STYLE } from './map-style';

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const servers = list(process.env.EXPO_PUBLIC_BEACON_SERVERS);
const SERVERS = servers.length ? servers : ['http://localhost:3001'];

/** Host as it appears in room ids (`unique@host`): the server's BEACON_HOST, normally its URL host. */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export const WORLD_CONFIG = {
  /** Beacon's game slug: every write names it. Servers that restrict BEACON_GAMES must list it. */
  game: 'stacked',
  /** Servers the client adds and verifies at start. */
  servers: SERVERS,
  /** Host the bundled challenges live on (room ids end in @host). */
  challengeHost: process.env.EXPO_PUBLIC_STACKED_CHALLENGE_HOST || hostOf(SERVERS[0]),
  /**
   * Identities allowed to mint official rewards. Empty = accept any validly
   * signed reward from the room's own minter (fine for development).
   */
  trustedMinters: list(process.env.EXPO_PUBLIC_STACKED_TRUSTED_MINTERS),
  /**
   * Accounts whose cards STACKED ignores in stacks (cheating, forged cards).
   * Operators also block them on the server (Moderation → Blocked accounts);
   * this hides the cards they already dropped.
   */
  blockedMinters: list(process.env.EXPO_PUBLIC_STACKED_BLOCKED_DIDS),
  /** MapLibre style: ours (map-style.ts), or the URL of another. Tiles from OpenFreeMap: free, no API key, open data. */
  mapStyle: process.env.EXPO_PUBLIC_STACKED_MAP_STYLE || MAP_STYLE,
};
