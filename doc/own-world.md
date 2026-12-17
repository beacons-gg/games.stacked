# Run a world of your own

STACKED's World runs on any Beacon server that admits the `stacked` game. Players read every
server in their build's list and write to the one that covers the place. Stacks and raids need
nothing from an operator: players place them. Challenges and card caches are placed by an
operator, whose identity signs their rewards.

## The server

Run a Beacon server ([beacons.gg/docs/run-a-server](https://beacons.gg/docs/run-a-server)), or use
the local one in `tools/beacon-local` ([develop.md](develop.md#a-local-beacon-server)).

| Setting | Value |
|---|---|
| Game | `stacked`: `BEACON_GAMES` must be empty, `*`, or include it |
| `BEACON_ACCESS_LEVEL` | `open`, so players write without asking to join |
| `BEACON_COVERAGE` | Must include each challenge's home (The Great Shuffle's is Vondelpark, Amsterdam). Empty covers the whole world |
| HTTPS | Required: iOS blocks `http://` in release builds |
| `BEACON_CORS_ORIGINS` | Only for the web build: add its origin. The apps don't need it |
| Version | 1.1.3 or later. On 1.2.0 and later, stacks' playing reactions expire ([card-stacks.md](card-stacks.md)) |

Then build the app with the server in `EXPO_PUBLIC_BEACON_SERVERS`
([develop.md](develop.md#the-settings)).

## The operator identity

The first `world:place` against a server makes an operator identity and keeps its key in
`tools/beacon-local/operator.<host>.local.json` (git ignores it, so `git clean -x` deletes it), or
wherever `STACKED_OPERATOR_KEY_FILE` points. For a server that isn't local, the script refuses to
make a new key unless you pass `--new-operator`.

**Back that file up.** It's the identity behind every official reward. Put the DID it prints in
`EXPO_PUBLIC_STACKED_TRUSTED_MINTERS`: a release build trusts only rewards that DID signed, and
none at all when the setting is empty.

## Challenges

Challenges are data in `src/world/challenges/definitions.ts`: the room, the goal, the opening and
closing times, the deal and the reward tiers. The server enforces the times, the tiers and a
`minScore` (runs scoring less are refused). `runsPerDay` (runs a player may start each day) is kept
by the app only: Beacon can't cap one player's contributions yet. Place
one, with its reward pools, once per server:

```bash
npm run world:place -- great-shuffle-2 https://beacon.example.org
npm run world:place -- high-rollers-3 https://beacon.example.org
```

The World tab shows the challenges, the open one live. To see one move without players:
`npm run world:simulate -- great-shuffle-2 40 7000` (a local server only).

A placed room's goals, dates and supplies can't change. To reset a challenge or change it, give it a
new `id` and a new room `unique` (any new ULID), place it, then release the app. Move the old
definition to `src/world/challenges/past.ts` and leave its room on the server: the app stops listing
it, but players can still restore the cards they claimed there.

## Card caches

A cache is a room of type `cache` at a real place, with a supply of cards: one per player, while
they last. Players find caches by position, so adding caches needs no app update. The spots are in
`scripts/world/caches/`, a list per region, each cache with its place and its card. Check where the
new ones are, then place them:

```bash
npx tsx scripts/world/place-caches.ts https://beacon.example.org --check
npx tsx scripts/world/place-caches.ts https://beacon.example.org
```

Both refuse a list with a repeated id, an impossible coordinate, a 7 (those are challenge rewards) or
two caches less than 6 miles apart, close enough to claim both from one spot. `--check` places
nothing: it prints the place the server's geocoder finds for each cache not yet placed.

The script uses the operator key and skips caches it already placed. It writes
`.expo/caches.<host>.qr.html`, one QR code per cache, signed by the operator, to print and post at
the spot. A player claims within 3 miles of a cache, or by scanning its QR code. The app checks
both, not the server ([beacon.md](beacon.md#what-beacon-cant-check)).

## Blocking an account

When an account cheats in a way that reaches other players, such as dropping one card into two
stacks, or players report its name or avatar (the player screen's Report lands in the operator
console's Moderation → Reports, or as an email to support on a server before Beacon 1.5), block it
on the server (in the operator console: Moderation → Blocked accounts). Add it to
`EXPO_PUBLIC_STACKED_BLOCKED_DIDS` too, which hides the cards it already dropped.
