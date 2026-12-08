/**
 * Demo/dev tool: contribute challenge runs as simulated players, so a local or
 * demo world has activity and the goal can be reached. Every contribution is a
 * real signed op from a fresh identity, exactly like a player's.
 *
 *   npm run world:simulate -- great-shuffle-2 40 7000     # 40 players, ~7,000 each
 */
import { createWallet, signItemProvenance, walletMinter } from '@beaconsgg/identity';
import { ulid } from 'ulid';
import { getBeacon, originForRoom } from '../../src/beacon/client';
import { CHALLENGES, contributionItem, roomId } from '../../src/world';

async function main() {
  const [id = CHALLENGES[0].id, countArg = '40', scoreArg = '7000'] = process.argv.slice(2);
  const def = CHALLENGES.find((c) => c.id === id);
  if (!def) throw new Error(`No challenge "${id}"`);
  const { client, servers } = await getBeacon();
  const local = servers.every((sv) => /localhost|127\.0\.0\.1/.test(sv.origin));
  if (!local && process.env.STACKED_ALLOW_SIMULATE !== '1') {
    throw new Error('Refusing to add simulated players to a non-local server. Set STACKED_ALLOW_SIMULATE=1 if you really mean it.');
  }
  const rid = roomId(def.room);
  const origin = originForRoom(servers, rid);
  if (!origin) throw new Error(`No configured server holds ${rid}`);

  let total = 0;
  for (let i = 0; i < Number(countArg); i++) {
    const wallet = createWallet();
    const score = Math.round(Number(scoreArg) * (0.6 + Math.random() * 0.8));
    const { birth, match } = contributionItem(def, { id: `sim-${ulid()}`, totalScore: score });
    const unique = ulid();
    const item = { unique, birth, match, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)) };
    const r = await client.sendOp(origin, wallet, rid, 'contribute', { item });
    if (!r.ok) throw new Error(`Refused: ${r.error}`);
    total += score;
  }
  console.log(`${countArg} simulated players contributed ${total.toLocaleString('en-US')} to ${def.title}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
