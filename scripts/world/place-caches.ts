/**
 * Operator tool: place card caches on a Beacon server and print the QR code
 * to post at each one.
 *
 *   npx tsx scripts/world/place-caches.ts                                      # CACHES on http://localhost:3001
 *   npx tsx scripts/world/place-caches.ts https://beacon.example.org           # a real server (needs the operator key)
 *   npx tsx scripts/world/place-caches.ts https://beacon.example.org --check   # where each new cache is; places nothing
 *
 * The list is in scripts/world/caches/, checked by cacheProblems before anything
 * else. --check asks the server's geocoder where each cache not yet placed is,
 * to catch a wrong coordinate.
 *
 * (Deliberately not an npm script: package.json scripts are part of the native
 * fingerprint, so adding one would cut OTA updates off from existing builds.)
 *
 * Idempotent: placed caches are recorded in tools/beacon-local/caches.<host>.local.json and
 * skipped next time. The printable QR sheet is regenerated each run at .expo/caches.<host>.qr.html.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient, registryOf, selectCoveringServer, type BeaconClient } from '@beaconsgg/client-sdk';
import { encode } from '@beaconsgg/geo';
import { signRoomProvenance, walletMinter } from '@beaconsgg/identity';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { ulid } from 'ulid';
import { signCacheQr } from '../../src/beacon/caches';
import { mintCards } from '../../src/beacon/placement';
import { CACHE_ROOM_TYPE, cachePolicy, formatCacheQr, WORLD_CONFIG } from '../../src/world';
import { CACHES, cacheProblems } from './caches';
import { isLocalServer, loadOperator } from './operator';

interface Placed {
  room: string;
  qr: string;
  name: string;
}

/** Where a point is, by the server's geocoder: "Zuid, Amsterdam, Noord-Holland, Nederland". */
async function describePlace(client: BeaconClient, origin: string, location: { lat: number; lng: number }): Promise<string> {
  try {
    const where = await client.getGeocode(origin, encode(location, 7));
    if (!where) return 'no geocoder on this server';
    return [where.neighborhood, where.city, where.state, where.country].filter(Boolean).join(', ');
  } catch (err) {
    return `geocoder failed: ${err instanceof Error ? err.message : err}`;
  }
}

async function main() {
  const serverUrl = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? WORLD_CONFIG.servers[0];
  const problems = cacheProblems(CACHES);
  if (problems.length) throw new Error(`Fix the cache list first:\n  ${problems.join('\n  ')}`);
  const client = createClient({ game: WORLD_CONFIG.game, connect: io });
  const server = await client.addServer(serverUrl);
  if (!server.verified) throw new Error(`No verified Beacon server at ${serverUrl}`);
  const host = new URL(server.origin).host;
  const recordFile = path.resolve(__dirname, `../../tools/beacon-local/caches.${host.replace(/[^a-z0-9.-]/gi, '_')}.local.json`);
  const placed: Record<string, Placed> = fs.existsSync(recordFile) ? JSON.parse(fs.readFileSync(recordFile, 'utf8')) : {};
  const registry = registryOf([server]);
  const unplaced = CACHES.filter((d) => !placed[d.id]).map((def) => ({ def, target: selectCoveringServer(registry, def.location) }));
  const uncovered = unplaced.filter((u) => !u.target).map((u) => u.def.name);
  if (uncovered.length) throw new Error(`${serverUrl} doesn't cover: ${uncovered.join(', ')}`);
  // Its room is still on the server, so a new cache near it would pass the spacing check.
  const ids = new Set(CACHES.map((d) => d.id));
  const dropped = Object.keys(placed).filter((id) => !ids.has(id));
  if (dropped.length) console.warn(`Placed, but no longer in the list (renamed?): ${dropped.join(', ')}`);

  if (process.argv.includes('--check')) {
    for (const { def } of unplaced) console.log(`${def.name}  →  ${await describePlace(client, server.origin, def.location)}`);
    process.exit(0);
  }

  const { operator, keyFile } = await loadOperator(serverUrl);
  console.log(`· ${CACHES.length - unplaced.length} caches already placed`);
  for (const { def, target } of unplaced) {
    const unique = ulid();
    const policy = cachePolicy();
    const result = await client.placeRoom(target!, operator, {
      type: CACHE_ROOM_TYPE,
      unique,
      mintedBy: signRoomProvenance({ unique, kind: CACHE_ROOM_TYPE, policy }, walletMinter(operator)),
      location: def.location,
      policy,
      name: def.name,
      initialRewards: mintCards(operator, def.card, def.supply),
    });
    if (!result.ok || !result.id) throw new Error(`Place refused for ${def.name}: ${result.error} ${result.message ?? ''}`);
    placed[def.id] = { room: result.id, name: def.name, qr: formatCacheQr(signCacheQr(result.id, operator)) };
    fs.writeFileSync(recordFile, JSON.stringify(placed, null, 2));
    console.log(`✔ ${def.name}: ${result.id} (${def.supply} cards)`);
  }

  // A printable sheet: one QR per cache, to post at the spot.
  const cards = await Promise.all(
    Object.values(placed).map(async (p) => {
      const svg = await QRCode.toString(p.qr, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      return `<section><h2>${p.name}</h2>${svg}<p>Open STACKED → World → this cache → Scan code.</p></section>`;
    }),
  );
  // Regenerated on every run from the record file; kept out of git (posted codes shouldn't be public online).
  const sheet = path.resolve(__dirname, `../../.expo/caches.${host.replace(/[^a-z0-9.-]/gi, '_')}.qr.html`);
  fs.mkdirSync(path.dirname(sheet), { recursive: true });
  fs.writeFileSync(
    sheet,
    `<!doctype html><meta charset="utf-8"><title>STACKED caches</title><style>body{font:16px system-ui;display:grid;grid-template-columns:repeat(2,1fr);gap:24px;padding:24px}section{border:1px solid #ccc;padding:16px;break-inside:avoid}svg{width:100%;max-width:260px}</style>${cards.join('')}`,
  );
  console.log(`QR sheet: ${sheet}`);
  console.log(`Operator (minter): ${operator.account.did}`);
  console.log(`Operator key file: ${keyFile}${isLocalServer(serverUrl) ? '' : '  ← back this up'}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
