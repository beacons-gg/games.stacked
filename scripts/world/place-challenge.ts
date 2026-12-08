/**
 * Operator tool: place a challenge's room on its Beacon host and seed its
 * reward pool with signed card items. Run once per challenge per host.
 *
 *   npm run world:place                       # the first challenge on http://localhost:3001
 *   npm run world:place -- great-shuffle-2 https://beacon.example.org
 *
 * The operator identity mints the rewards, so clients can check a reward's
 * provenance. Its key is kept per server in tools/beacon-local/operator.<host>.local.json
 * (gitignored), or wherever STACKED_OPERATOR_KEY_FILE points. For a public
 * server, back that file up somewhere safe: it is the identity behind every
 * official reward. Put the printed DID in EXPO_PUBLIC_STACKED_TRUSTED_MINTERS
 * (an EAS environment variable) so clients only accept rewards it minted.
 */
import { createClient, registryOf, selectCoveringServer } from '@beaconsgg/client-sdk';
import { io } from 'socket.io-client';
import { challengePlacement } from '../../src/beacon/placement';
import { CHALLENGES, roomId, WORLD_CONFIG } from '../../src/world';
import { loadOperator } from './operator';

async function main() {
  const id = process.argv[2] ?? CHALLENGES[0].id;
  const serverUrl = process.argv[3] ?? WORLD_CONFIG.servers[0];
  const def = CHALLENGES.find((c) => c.id === id);
  if (!def) throw new Error(`No challenge "${id}"`);

  const { operator, keyFile } = await loadOperator(serverUrl);
  const client = createClient({ game: WORLD_CONFIG.game, connect: io });
  const server = await client.addServer(serverUrl);
  if (!server.verified) throw new Error(`No verified Beacon server at ${serverUrl}`);
  const target = selectCoveringServer(registryOf([server]), def.home);
  if (!target) throw new Error(`${serverUrl} does not cover ${def.home.name}`);

  // The room lives on this server's host, whatever the bundled config says.
  const room = { ...def.room, host: new URL(server.origin).host };
  const rid = roomId(room);
  const existing = await client.resolveRoom(target, rid).catch(() => null);
  if (existing) {
    console.log(`Already placed: ${rid} (version ${existing.version})`);
  } else {
    const placed = await client.placeRoom(target, operator, challengePlacement(def, operator, room.unique));
    if (!placed.ok || !placed.id) throw new Error(`Place refused: ${placed.error} ${placed.message ?? ''}`);
    if (placed.id !== rid)
      console.warn(`Placed as ${placed.id}: the server's BEACON_HOST differs from its URL host; set EXPO_PUBLIC_STACKED_CHALLENGE_HOST`);
    console.log(`Placed ${placed.id}: ${def.rewards.map((t) => `${t.supply} rewards at ${t.goal}`).join(', ')}`);
  }
  console.log(`Operator (reward minter): ${operator.account.did}`);
  console.log(`Operator key file: ${keyFile}${serverUrl.includes('localhost') ? '' : '  ← back this up'}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
