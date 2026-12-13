# How STACKED uses Beacon

STACKED's World runs on [Beacon](https://beacons.gg), an open server network for games played at
real places. There is no STACKED backend: Beacon servers hold the shared rooms and enforce their
policies, and the app does the rest. Checked against Beacon 1.8.0 servers and the 1.11.0 packages
(`@beaconsgg/client-sdk`, `identity`, `protocol-types` and `geo`).

## Principles

1. **The Arcade never waits on Beacon.** Card play, scoring, saves and best scores are local.
   Beacon is reached only at the edges of the World. When no server answers, the World tab says so and the
   Arcade plays as normal.
2. **Only Beacon's own operations.** Every World feature is a room with a policy, run with the
   seven room ops (`add`, `take`, `list`, `contribute`, `claim`, `collect`, `react`). Races, such as
   two players claiming the last reward, are settled by the server, never by the app reading,
   changing and writing state.
3. **The engine never imports Beacon.** A challenge hands the engine a seed, a deck and starting
   bonus cards (`src/world/challenges/game-config.ts`), and nothing else.
4. **No server in game logic.** Every room id is `unique@host`, and the servers come from build
   settings (`src/world/config.ts`). Content can live on more than one server.

## Identity

A player's identity is a Beacon account: a key, not a login (`src/beacon/identity.ts`,
`src/hooks/use-beacon.tsx`).

- **Phones** make one silently on first launch and keep it in the secure store. The Identity
  screen shows the recovery phrase, and switches to another identity from its phrase, including
  one from another Beacon game.
- **Browsers** keep it in a passphrase vault. A reload locks the vault, so the player types the
  passphrase on each visit, and unlocking makes a session key that lasts 7 days. The app asks again
  before the session expires, rather than let the server refuse a write.
- **Names and avatars** live in the player's Beacon profile (`src/beacon/profiles.ts`), which any
  Beacon game can set. STACKED reads the newest copy that verifies from every server, and cleans
  names of control and bidirectional characters before showing them.
- **Deleting.** The Identity screen's Delete my identity (`src/beacon/delete-identity.ts`) deletes
  the card backup on every server that keeps it, clears the name and avatar on every server and lists the device as revoked, deletes everything STACKED keeps
  on the device and then the keys (or a browser's encrypted phrase), and restarts the app as on a
  first launch. An identity is
  a key, not an account, so there's no account record to remove. Cards it dropped and scores it
  added stay with the other players, signed by its ID with no name. If a server can't be cleared,
  nothing is deleted unless the player chooses to delete on the device only.
- **Offensive names and avatars** are hidden when shown and refused when saved
  (`src/beacon/moderation.ts`: the obscenity library's English set plus Dutch and hate terms), so
  a name set in another Beacon game is checked too. Other players' photos aren't shown, only their
  emoji avatars.
- **Joining the World.** Every World action that's signed or that others see (start or join a raid,
  add a run to a challenge or claim its reward, drop or take a card, claim a cache, report a player)
  goes through `useJoinWorld()` (`src/components/join-world.tsx`). A player who agreed to the terms
  and has an identity ready goes straight through. Otherwise one sheet asks for a name and avatar
  (the generated name and an emoji are filled in, so one tap is enough), agreement to the terms of use
  (`src/components/terms.tsx`, also at `/terms`; Google Play requires it) and, in a browser, a
  passphrase, then shows the new recovery phrase once. A browser that knows the player only asks to
  unlock. Then the action carries on by itself.
- **Blocking and reporting.** Tapping another player's name opens their player screen. Block hides
  their name, avatar and feed lines on that device (`src/storage/blocked.ts`); their scores still
  count. Report sends a signed Beacon report (`src/beacon/reports.ts`, `client.report`) with a
  reason and an optional note to every server that lists the `reports` capability, into its
  Moderation → Reports queue, where an operator can block the account
  ([own-world.md](own-world.md#blocking-an-account)). With no such server, or none reachable,
  Report emails support with the player's ID instead.

## Cards are signed items

A card from the World is a signed Beacon item whose `birth` is
`{ kind: 'card', rank, suit, variant }`, plus its back when it isn't Classic. The app checks the signature with
`verifyItemProvenance`, then parses `birth` with its own schema and refuses unknown variants.

- **Rewards** from challenges and caches must be signed by a trusted operator
  (`EXPO_PUBLIC_STACKED_TRUSTED_MINTERS`, `src/beacon/trust.ts`).
- **Cards dropped in stacks** are signed by the player who first dropped them, so a forged or
  copied card always names the account that made it.
- A card the player puts in their Arcade deck replaces the plain card. The deck stays 52 cards, so
  the odds never change, only the payoffs.

## The features

| Feature | Room | Who places it | The server enforces |
|---|---|---|---|
| Community challenges | `challenge` | The operator ([own-world.md](own-world.md)) | Opening and closing times, contributions only from players, each reward tier paid once per player when the total reaches it |
| Card caches | `cache` | The operator | One card per player, until the supply runs out |
| Stacks | `stack` | The first player to drop a card there | 52 cards at most, anyone may take one, the stack closes when empty ([card-stacks.md](card-stacks.md)) |
| Raids | `raid` | The player who spends a pass | Scores only while open, six players at most ([raids.md](raids.md)) |

The policies are built in `src/world` (`challenges/policy.ts`, and each feature's `index.ts`), and
the room ops are in `src/beacon`. Every feature has integration tests against a live server
(`src/beacon/__tests__/*.integration.test.ts`, run with `BEACON_TEST_SERVER`).

### Challenges

Everyone plays the same seeded deal, so scores are comparable. A finished run is saved on the
device as a draft before it's sent, so it's never lost offline. Sending is safe to repeat: the
signed item and its nonce are saved first, a retry re-reads the room, and a server refuses an item
it already holds. When the total reaches a tier's goal, each contributor can collect one card from
that tier's pool, while its supply lasts.

### Live rooms

Screens that show a room follow it over Beacon's live channel and re-read it on every change and
on reconnect, without polling.

### Backup

Cards from packs, objectives and stacks, and the rest of what a player built up, are backed up with
Beacon app data (`src/backup/`): one save, `main`, that the SDK encrypts on the device with the
identity's key, so no server can read it.

- **What's in it** (`src/backup/save.ts`): the cards held on the device and which ones left it, the
  copies ever collected, the caches claimed from, the deck, the cards dropped, achievements, Arcade
  bests, raid passes, the Street Deal best, blocked players and the terms version. Only STACKED's
  own data. Settings and the last map area stay on the device.
- **Merging** (`src/backup/merge.ts`): two devices' saves merge the same in any order. A card dropped
  on one device leaves the others, and comes back only when it's won back; the drop is noted by the
  copy's own `acquiredAt`, so device clocks are never compared. Anything else that changes carries
  the time it changed, and the newer change wins. Counts take the higher device's.
- **When it syncs** (`src/backup/sync.ts`): once the identity is ready, 3 minutes after a change,
  and when the app goes to the background. A sync with nothing new writes nothing, and the Arcade
  never waits on it. The first backup waits for the first cards, so a silent identity puts nothing on
  a server. Before a device or stack card is dropped, the app catches up for up to 4 seconds, so a
  card already dropped on another device isn't dropped twice.
- **Servers** (`src/backup/servers.ts`): the World's servers that offer `appdata`, at most two. The
  profile names them (`appData`, readable only with the account root), so the player's other
  devices find them.
- **On or off.** Backup is on by default. Turning it off on the Identity screen publishes the empty
  list first, so no device writes again, then deletes the backup on the server, so an old one can
  never come back. The cards on every device are kept. A device that sees the list emptied turns
  off too and deletes what it backed up. Turning it on again starts from the cards on the device.
- **Restoring.** "Restore my cards" on the Identity screen reads the World cards from the rooms the
  game knows about (the challenges, and the caches claimed from: Beacon has no list of what a player
  owns) and syncs the backup. A restored identity merges the cards on the device into its backup.
- **What the player is asked**, on the Identity screen, never as a pop-up: a backup deleted on
  another device (the cards on this device are kept: back them up again, or turn backup off), a
  backup from a device the player removed (use it, or start fresh; nothing from a removed device
  merges otherwise, as it may be a thief's), a server that didn't answer, and a backup from a newer
  STACKED (update to load it).
- **Not covered.** Two devices dropping the same card within one sync, or offline, can both get
  through, as with a changed app ([What Beacon can't check](#what-beacon-cant-check)). Anyone with the
  recovery phrase can open the backup.

## What Beacon can't check

The server never runs game logic, so some rules are kept by the app only:

- **Scores** are reported by players. A challenge shows community progress, not a verified result.
- **Presence.** A cache asks for GPS within 3 miles, or a QR code the operator signed over the
  room id. Stacks and raids use the same distance check. A changed app can get past it.
- **One card in two stacks.** A server refuses an item a room already holds, but it doesn't track
  items across rooms, so a changed app could drop a card it took into a second stack. The account
  that does it is named by the card's signature and can be blocked on the server.

In a cooperative game a cheat mostly affects the cheater's own result, so these stay as they are.
Two Beacon features would close most of the gap: a per-contributor limit in a policy, and a
witness signature (from a QR code or a device on site) that a server could check for presence.

## Servers

A server before 1.2.0 refuses a policy with a reaction `ttl`. The app checks each server's
descriptor with `unsupportedPolicyFeatures` and places a stack there without one, so stacks work
on 1.1.3 too. The other features need 1.1.3 or later.
