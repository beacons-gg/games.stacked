import { createClient, registryOf, resolveServerForId, type ServerEntry } from '@beaconsgg/client-sdk';
import { io } from 'socket.io-client';
import { WORLD_CONFIG } from '@/world/config';

/**
 * One Beacon client for the app, created lazily the first time the World is
 * touched; the Arcade never calls this. Servers come from WORLD_CONFIG, each
 * verified by its signed descriptor; unreachable ones are skipped.
 */
export type BeaconClient = ReturnType<typeof createClient>;

let pending: Promise<{ client: BeaconClient; servers: ServerEntry[] }> | null = null;

export function getBeacon() {
  if (!pending) {
    pending = (async () => {
      const client = createClient({ game: WORLD_CONFIG.game, connect: io });
      const results = await Promise.allSettled(WORLD_CONFIG.servers.map((url) => client.addServer(url)));
      const servers = results.flatMap((r) => (r.status === 'fulfilled' && r.value.verified ? [r.value] : []));
      if (servers.length === 0) {
        pending = null; // retry next time
        throw new Error('No Beacon server reachable');
      }
      return { client, servers };
    })();
  }
  return pending;
}

/** The origin that holds a room id (`unique@host`), across all verified servers. */
export function originForRoom(servers: ServerEntry[], id: string): string | null {
  return resolveServerForId(id, registryOf(servers));
}

/** Live updates for one room by id: calls onChange on every change and reconnect. Returns the way to stop. */
export async function subscribeRoomById(id: string, onChange: () => void, what = 'room'): Promise<() => void> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, id);
  if (!origin) throw new Error(`This ${what}’s server isn’t in your list.`);
  const socket = client.subscribeRoom(origin, id, () => onChange(), () => onChange());
  return () => socket.disconnect();
}
