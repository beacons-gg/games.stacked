/**
 * Beacon smoke test: a miniature "Great Shuffle" played against a real server.
 *
 * Platform-neutral on purpose. The same steps run from Node (scripts/beacon-smoke.ts)
 * and inside the app on iOS, Android and web (src/app/dev/beacon.tsx), so a failure
 * on one platform points at that platform, not at our room logic.
 *
 * It checks what the spike needs to know: the server verifies, wallets sign, a room
 * can be placed and subscribed to, contributions add up to a goal, live deltas
 * arrive, and two players racing for the last reward get exactly one winner.
 */
import { createClient, registryOf, selectCoveringServer } from '@beaconsgg/client-sdk';
import { createWallet, signItemProvenance, signRoomProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import type { LiveEvent, Policy } from '@beaconsgg/protocol-types';
import { io } from 'socket.io-client';
import { ulid } from 'ulid';
import { WORLD_CONFIG } from '@/world/config';


export interface SmokeStep {
  name: string;
  ok: boolean;
  ms: number;
  detail?: string;
}

export interface SmokeOptions {
  serverUrl: string;
  /** The player's own wallet (from secure storage or the web vault). Defaults to a fresh one. */
  player?: Wallet;
  /** Any coordinate the server covers. Rooms must be placed somewhere. */
  place?: { lat: number; lng: number };
  log?: (step: SmokeStep) => void;
}

/** The Great Shuffle policy, shrunk: contribute scores; at the goal, contributors collect one reward. */
function smokePolicy(goal: number): Policy {
  return {
    type: 'challenge',
    ops: {
      contribute: { role: 'public' },
      collect: { role: 'contributor' },
      list: { role: 'public' },
    },
    accept: { class: ['run-score'] },
    // Passes (≥ 1) once the summed scores reach the goal.
    grant: {
      op: 'collect',
      from: 'rewards',
      count: 1,
      when: { '+': [{ '-': [{ sum: [{ var: 'contents' }, 'score'] }, goal] }, 1] },
    },
  };
}

function mint(wallet: Wallet, birth: Record<string, unknown>, match?: { class?: string; levels?: Record<string, number> }) {
  const unique = ulid();
  return { unique, birth, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)), ...(match ? { match } : {}) };
}

const granted = (result: unknown): unknown[] => {
  const r = result as { granted?: unknown[] } | undefined;
  return Array.isArray(r?.granted) ? r.granted : [];
};

export async function runSmoke(opts: SmokeOptions): Promise<SmokeStep[]> {
  const steps: SmokeStep[] = [];
  const step = async <T>(name: string, fn: () => Promise<T> | T, describe?: (v: T) => string): Promise<T> => {
    const t0 = Date.now();
    try {
      const value = await fn();
      const s = { name, ok: true, ms: Date.now() - t0, detail: describe?.(value) };
      steps.push(s);
      opts.log?.(s);
      return value;
    } catch (err) {
      const s = { name, ok: false, ms: Date.now() - t0, detail: err instanceof Error ? err.message : String(err) };
      steps.push(s);
      opts.log?.(s);
      throw err;
    }
  };

  const place = opts.place ?? { lat: 52.3676, lng: 4.9041 };
  const client = createClient({ game: WORLD_CONFIG.game, connect: io });

  try {
    const server = await step('Server descriptor verified', () => client.addServer(opts.serverUrl), (s) => {
      if (!s.verified) throw new Error(`not verified at ${opts.serverUrl}`);
      return s.descriptor?.name ?? 'ok';
    });
    const target = await step('Server covers the place', () => {
      const t = selectCoveringServer(registryOf([server]), place);
      if (!t) throw new Error('no server covers this place');
      return t;
    });

    const player = opts.player ?? (await step('Create player wallet', () => createWallet()));
    const rival = await step('Create rival wallet', () => createWallet());
    const host = await step('Create host wallet', () => createWallet());

    // One reward: two players will race for it.
    const goal = 100;
    const roomId = await step('Place challenge room', async () => {
      const policy = smokePolicy(goal);
      const unique = ulid();
      const placed = await client.placeRoom(target, host, {
        type: 'challenge',
        unique,
        mintedBy: signRoomProvenance({ unique, kind: 'challenge', policy }, walletMinter(host)),
        location: place,
        policy,
        name: 'Smoke Shuffle',
        initialRewards: [mint(host, { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' })],
      });
      if (!placed.ok || !placed.id) throw new Error(`place refused: ${placed.error} ${placed.message ?? ''}`);
      return placed.id;
    }, (id) => id);

    const deltas: LiveEvent[] = [];
    const socket = await step('Live subscription connected', async () => {
      const s = client.subscribeRoom(target, roomId, (e) => deltas.push(e));
      const deadline = Date.now() + 8000;
      while (!s.connected && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
      if (!s.connected) throw new Error('socket did not connect within 8s');
      return s;
    });

    const contribute = (w: Wallet, score: number) =>
      client.sendOp(target, w, roomId, 'contribute', {
        item: mint(w, { kind: 'run-score', score }, { class: 'run-score', levels: { score } }),
      });

    await step('Player contributes 60', async () => {
      const r = await contribute(player, 60);
      if (!r.ok) throw new Error(`refused: ${r.error}`);
      return r.version;
    }, (v) => `room version ${v}`);

    await step('Collect before goal grants nothing', async () => {
      const r = await client.sendOp(target, player, roomId, 'collect', {});
      if (!r.ok) throw new Error(`refused: ${r.error}`);
      if (granted(r.result).length) throw new Error('granted before the goal');
    });

    await step('Rival contributes 50 (goal reached)', async () => {
      const r = await contribute(rival, 50);
      if (!r.ok) throw new Error(`refused: ${r.error}`);
    });

    await step('Race for the last reward: exactly one winner', async () => {
      const [a, b] = await Promise.all([
        client.sendOp(target, player, roomId, 'collect', {}),
        client.sendOp(target, rival, roomId, 'collect', {}),
      ]);
      const wins = [a, b].filter((r) => r.ok && granted(r.result).length > 0).length;
      const fails = [a, b].filter((r) => !r.ok).map((r) => (r.ok ? '' : r.error));
      if (wins !== 1) throw new Error(`winners: ${wins}, refusals: ${fails.join(',') || 'none'}`);
      return [a, b].map((r) => (r.ok ? `granted ${granted(r.result).length}` : r.error)).join(' / ');
    }, (s) => s);

    await step('Live deltas received', async () => {
      const deadline = Date.now() + 3000;
      while (deltas.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
      if (deltas.length === 0) throw new Error('no deltas');
      return deltas.length;
    }, (n) => `${n} deltas`);

    await step('Room reads back', async () => {
      const room = await client.resolveRoom(target, roomId);
      if (!room) throw new Error('room not found');
      return room.version;
    }, (v) => `version ${v}`);

    socket.disconnect();
  } catch {
    // Already recorded as a failed step.
  }
  return steps;
}
