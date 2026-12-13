# Develop

STACKED is an Expo app (SDK 57, React Native 0.86) for iOS, Android and the web, in
TypeScript. It needs Node 24 (`.nvmrc`) and, for the World, Docker.

## Run it

```bash
nvm use            # Node 24
npm install
npm run web        # in a browser
npm run android    # or: npm run ios (a development build, for the native modules)

npm test           # Vitest: engine, world, Beacon layer and app config
npm run typecheck
npm run lint
npm run sim        # the balance simulator, below
npm run build:web  # a static web export in dist/
```

In a fresh clone, `npm run typecheck` needs Expo's generated types (`expo-env.d.ts`, git-ignored)
first: `npx expo start` writes them, or `npx expo customize tsconfig.json` without starting anything.

The Arcade needs nothing else. The World needs a Beacon server: without one, the World tab says the shared
world can't be reached and the Arcade plays as normal.

Native development builds use `expo-dev-client`. Build one locally with `npm run android` or
`npm run ios`, or on EAS with `npx eas-cli@latest build --profile development`. The EAS project in
`app.json` is the maintainers'; a fork links its own with `npx eas-cli@latest init`.

## A local Beacon server

```bash
docker compose -f tools/beacon-local/compose.yaml up -d --wait   # a Beacon server on :3001
```

With no `EXPO_PUBLIC_BEACON_SERVERS` set, the app uses `http://localhost:3001`. To fill it:

```bash
npm run world:place                                  # place The Great Shuffle and its rewards
npm run world:simulate -- great-shuffle-2 40 7000    # other players contribute
npx tsx scripts/world/place-caches.ts http://localhost:3001   # card caches
BEACON_TEST_SERVER=http://localhost:3001 npm test    # include the live-server tests
```

`world:place` makes an operator identity for the server and keeps its key in
`tools/beacon-local/operator.<host>.local.json`, which git ignores.
[own-world.md](own-world.md) has the rest.

The Beacon smoke test plays a small challenge against the server, with a race for its last reward:

```bash
npm run beacon:smoke
# or in a development build: You → "Dev: Beacon smoke test" (/dev/beacon)
```

Development builds also have `/dev/native`, which checks each native module on a device, and
`/dev/cards`, which shows every card variant.

## The settings

The World's settings are baked into the bundle when it is built (`src/world/config.ts`):

| Variable | What it is |
|---|---|
| `EXPO_PUBLIC_BEACON_SERVERS` | The Beacon servers, comma-separated. Default: `http://localhost:3001` |
| `EXPO_PUBLIC_STACKED_CHALLENGE_HOST` | The host the bundled challenges live on. Default: the first server's host |
| `EXPO_PUBLIC_STACKED_TRUSTED_MINTERS` | The operator DIDs whose rewards are trusted. Empty: a development build trusts each room's own minter, and a release build trusts no reward |
| `EXPO_PUBLIC_STACKED_BLOCKED_DIDS` | Accounts whose cards are hidden in stacks |
| `EXPO_PUBLIC_STACKED_MAP_STYLE` | The URL of a MapLibre style. Default: STACKED's own (`src/world/map-style.ts`): OpenFreeMap's dark style in the game's colours |

## Layout

```text
src/
├── app/            Expo Router screens: home, run, collection, identity, discover, street, challenge, cache, stack, raid, dev (development builds only)
├── game/           The card game, in pure TypeScript: no React, Expo or Beacon imports
│   ├── types/      Cards, hands, the special-card effect model, RunState
│   ├── engine/     random, cards, hands, modifiers, scoring, upgrades, run
│   └── data/       rules, hands, bonus cards and variants: all the balance lives here
├── world/          The World as data: challenges, caches, stacks, raids, their policies and summaries, and Street Deal's daily deal (pure)
├── beacon/         All Beacon I/O: the client, identity, profiles, and each feature's room ops
├── collection/     Packs, the deck and what each card is worth
├── progress/       Daily objectives and achievements
├── cosmetics/      Frames and card backs
├── hooks/          React glue: the engine, the identity, live rooms
├── storage/        Saves, the profile, settings and cards on the device (AsyncStorage, which works on the web too)
├── components/     Cards, bonus cards, the score table, sheets and overlays
└── theme/
scripts/            The balance simulators (simulate.ts, street-sim.ts), operator tools (world/), asset generators
tools/beacon-local/ The local Beacon server
deploy/web/         The web build in Docker, and the site's landing page (landing/)
```

## Engine rules worth knowing

- **Pure and deterministic.** Every engine function returns a new `RunState`. Time and the seed
  are passed in, so the same inputs always give the same outputs.
- **Seeded streams.** Each round's deck order and special-card offer come only from
  `seed + round`, never from what the player did earlier. Everyone who plays the same seed sees
  the same cards, which is what makes shared challenges fair:
  `createRun(data, seed, now, { challenge: { id, startingUpgrades } })`. Random card effects
  (Glitch, Chaos, Lucky) use a separate stream that is saved with the run.
- **Partial hands.** Straights and flushes need all five cards. Pairs, three or four of a kind
  and full houses can be played with just the cards that form them; any extra cards are kickers
  and don't score. High Card scores only its highest card. Cards score in the order they were
  selected, which the badge on each card shows.
- **Bonus cards are data** (`upgrades` in the code). Each one is a list of typed effects (`card_mult`, `hand_xmult`,
  `retrigger`, `copy_left`, …) in `src/game/types`. Scoring always runs in this order:
  1. Base chips and mult for the hand.
  2. Each scoring card, with its own effects and its variant's.
  3. Hand bonuses that add.
  4. Hand bonuses that multiply.

  A card that reuses existing effect types is only a data change. A new effect type needs one
  handler in `scoring.ts`.
- **The breakdown never gives away luck.** `breakdownHand` scores only what's certain and lists
  the chance effects apart, so a player can't read the seeded luck before playing.
- **Tests read balance from the data**, so rebalancing doesn't break the suite.

## Balance

Treat every number as a starting point. To change one, edit `src/game/data/*` and run
`npm run sim`. The simulator plays thousands of runs with a casual bot that plays sensibly and
picks bonus cards at random.

| Setup | Clears round 1 | Wins the run |
|---|---:|---:|
| A 5-card hand, targets 300 / 750 / 1.5k / 3k / 6k | 11% | 0% |
| A 7-card hand, the same targets | 70% | 0.8% |
| **Now: a 7-card hand, targets 180 / 420 / 800 / 1.4k / 2.6k** | **94%** | **33%** |
| Now, but never taking a bonus card | 97% | 0% |

The last row is the one that matters: bonus cards are what win runs. With a 5-card hand, a
5-card play is the whole hand, so the 7-card hand is also what gives players a choice.

## The web build in Docker

`deploy/web` builds the web app and serves it with Caddy, in one small image:

```bash
docker compose -f deploy/web/compose.yaml up -d --build      # http://localhost:8080

# On a server with a domain pointing at it (Caddy fetches the certificate itself):
SITE_ADDRESS=play.example.com HTTP_PORT=80 HTTPS_PORT=443 \
  docker compose -f deploy/web/compose.yaml up -d --build
```

- **HTTPS is required** for anything but `localhost`: the browser identity vault needs
  WebCrypto, which browsers only offer on secure pages.
- **The Beacon server must allow the site's origin** in `BEACON_CORS_ORIGINS`. Without it the
  Arcade works, but the World can't reach the server.
- The settings are compose variables (`BEACON_SERVERS`, `TRUSTED_MINTERS`, `CHALLENGE_HOST`,
  `BLOCKED_DIDS`, `MAP_STYLE`), passed to the image as its `EXPO_PUBLIC_*` build args. They
  default to the public beta server and its operator. Each release also pushes this image, built with the production settings, to GHCR
  ([releasing.md](releasing.md#the-web-build-and-the-stores-pages)). The build refuses `localhost` and `http://` servers
  unless `LOCAL_SERVER_OK=1`.
