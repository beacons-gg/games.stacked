# Card stacks, copies and cosmetics

A stack holds a deck's worth of cards: 52 at most.

## The idea

Players collect more than one copy of a card. They drop spare copies on the map in **stacks**, and
other players near the stack win a card from it by playing a short run. Copies also unlock
**cosmetics** (a gold border on the 10th copy), and later card styles, card backs and play effects
that can be found on the map or sold in a store.

## Stacks on Beacon (checked against local Beacon servers 1.1.2 to 1.2.0)

A stack is a Beacon room. Its policy is signed at placement and never changes.

```ts
{
  type: 'stack',
  ops: { add: public, take: public, list: public, react: { role: 'public', ttl: '900s' } },
  accept: { class: ['card'], capacity: 52 },
  onEmpty: 'close',
}
```

What the server does, tried on the local server:

| Step | Result |
| --- | --- |
| Place a stack with the first card in `initialContents` | OK: the dropper places the room and the card in one op |
| Add cards up to the capacity (tried with 3) | OK, then one more is refused `full` |
| Find it by its geohash-7 cell with `discoverCells` | OK |
| `react` on a card (`kind: 'playing'`) | OK, stored in `state.reactions` with `by` and `at` |
| Take every card | OK; taking the last one closes the stack |
| Any op after that | `expired`, and `resolveRoom` returns `null` |

- **Where:** the stack sits at the **center of the player's geohash-7 cell** (about 150 m across), never
  at the player's position. Dropping looks for an open stack with room in that cell first and adds to
  it; only when there is none does the player place a new stack.
- **Who owns what:** after `add` a card has no owner and anyone may take it. `take` removes it from
  the stack and makes the taker its owner; the signed item then lives on the taker's phone until they
  drop it again.
- **Winning a card:** near the stack (the same 3-mile reach as caches), the player plays a two-round
  pickup run, seeded by the stack so everyone faces the same deal. After winning they pick any card
  still in the stack and the app sends `take`. If someone else got there first the take is refused and
  the player picks another (or the stack has closed). Starting a pickup run posts a `react` so others
  see "2 players are going for these cards".
- **Playing reactions expire** (Beacon server 1.2.0): `ttl: '900s'` on `react` makes
  each reaction count for 15 minutes. An expired one frees its slot (a room holds at most 500), and a
  player's repeat refreshes theirs instead of adding one. Reads still return expired entries until the
  next reaction prunes them, so the app counts only those inside the stack's own `ttl`. Stacks placed
  earlier have no `ttl`: their reactions pile up and the app leaves out those older than 15 minutes.
  A server before 1.2.0 refuses a policy with `ttl`, so the app checks the server's descriptor
  (`unsupportedPolicyFeatures`) and places the stack there without one. Tested on local 1.2.0 and
  1.1.3 servers (src/beacon/__tests__/stacks.integration.test.ts).
- **What Beacon can't check:** the server never runs game logic, so the two rounds and the distance
  are checked by the app only, like the cache GPS check today.

### One card in two stacks: blocked by account, not tracked by servers

A Beacon server doesn't track where every item is, and won't: Beacon works
across servers, and whoever holds an item owns it.

- **Beacon 1.1.3** (beacon.server PR #5) refuses an item a room already holds, so one stack never
  holds the same card twice. Tried on the local server: re-adding a held card answers `invalid`.
- **Across stacks**, a modified app can still drop a card it took into a second stack. Players who
  do that and affect others get their account blocked on the server they play on. A cheat that
  only affects the cheater's own game is left alone.
- **Who added a card:** a stack's state doesn't say, but the live `itemAdded` delta carries `by`,
  so a client or the server's logs can show who put a copy in.
- The app also shows each card once per stack and never keeps a card it already holds.

## Signed cards

Every card that goes on the map is a signed Beacon item, so a forged or duplicated card always
names the account that made it, and an operator can block that account (Moderation → Blocked
accounts).

- **Daily-pack and objective cards** are signed with the player's own identity when they are
  dropped. The signature binds `birth` (`{ kind: 'card', rank, suit, variant, src }`) to a fresh
  ULID.
- **Cards won from stacks** keep the signature they arrived with and can be dropped again as they are.
- **Challenge and cache rewards** stay with the player: they still sit in their Beacon room owned by
  the player, so dropping one would leave a copy behind. They become droppable only if their rooms
  let the owner take them out (a `take` op in the challenge and cache policies).
- **Checking a card from someone else:** `verifyItemProvenance`, then parse `birth` with our own
  schema (unknown variants refused). Cards made by an account on `EXPO_PUBLIC_STACKED_BLOCKED_DIDS`
  are hidden.
- **Hardening for later:** draw packs from the player's DID and pack number and sign that into
  `birth`, so any phone can check a pack card was really in that pack.

## Copies and cosmetics

- **Copies** are counted per card and variant. A **lifetime count** ("ever collected") is kept apart
  from the copies held now, so dropping extras never takes a milestone away.
- **Milestone frames:** 5 copies ever → silver border, 10 → gold. Cosmetic only: scoring never
  changes, so challenges stay fair.
- **Store-ready from the start:** every cosmetic (frame, card back, card style, play effect) is an
  entry in one catalogue with an id, a kind, a rarity and its sources (`milestone`, `stack`, `cache`,
  `pack`, later `store` with a product id). Owning one and wearing it are kept apart. Art lives on
  the Beacon server's media storage (`putMedia`, `<hash>@host`), so new art needs no app update.
  A later store only adds products to the catalogue and a service that checks a receipt and signs
  the item.

## Seals

A sunburst seal on a card's top-left corner says what the card means for the player's collection, and
nothing else (src/collection/seals.ts; drawn by src/components/card-seal.tsx). Deck marks, rarity and
map badges keep their own look.

| Seal | Meaning |
| --- | --- |
| NEW | Not in the collection, with any back. On a bonus card in a run: never met before. |
| A card and a plus | In the collection, but not with this back |
| 5TH, 10TH | This copy earns the silver or gold frame |
| ×2 | How many the player has with this back |
| LAST | Dropping it gives away the only copy with this back |

- **Where:** cards to pick (Street Deal, stacks, bonus cards), cards to go for (caches, challenge
  rewards), cards just given (packs, objectives, raids, mystery cards), and LAST on the card picked to drop.
- **A variant is its own card:** a Neon 7♥ doesn't make a Foil 7♥ any less new.
- **The "new" counts** on nearby stacks count new backs too: each back is a card to collect.

## Card backs

- **Every card copy has a back**, and it's part of the card: an Art Deco Foil 7♥ and a Classic Foil 7♥
  are two cards to collect (960 in all with two backs). Cards from before backs are Classic.
- **Where backs come from:** about 1 in 6 daily-pack and objective cards are Art Deco (drawn from
  their own random stream, so packs still draw the same cards as before). Challenge and cache
  cards can name a back in their signed `birth`. Your first drop in a stack earns an Art Deco copy
  of the card you dropped.
- **The back travels with the card:** it's signed into `birth` (left out for Classic), so a card
  dropped Art Deco is won Art Deco.
- **Runs:** a deck slot remembers which copy (and back) it uses. Cards turn over from their own back
  as they're dealt, and the draw pile shows the next card's real back. That can show a bonus card
  is coming, on purpose.
- **Stacks:** each card shows its back, and opens Card details with that back, so you can turn it
  over in the 3D viewer before playing for it.
- **Frames** still count every back together (5 copies of a card and variant, any back).

## Rewards for sharing

Frames reward keeping copies, so sharing needs its own reasons. All of it is
kept on the dropper's phone (src/storage/shares.ts); no server tracks who
dropped what, in line with the duplication policy above.

- **A mystery card for every drop.** Each card dropped earns one face-down card
  (the `mystery` pack: a bit better than a daily-pack card), turned over on the
  drop screen. Once per Beacon item: a card won back and dropped again earns
  nothing new.
- **The Dealer back, only from sharing.** When another player wins a card you
  dropped, you get a Dealer-back copy of that card. The phone notices on its
  own: Home (at most every 5 minutes) and the Your shared cards screen read the
  stacks it dropped into. A card that's gone, and isn't in your own collection,
  was won; a stack that has closed was emptied, since stacks have no time limit.
  A card you took back yourself earns nothing. No notification is sent; Home
  shows a "Your shared cards" tile with a NEW DEALER badge.
- **Keepsakes can't be dropped.** Mystery and Dealer cards stay with the player
  (`isKeepsake` in src/collection/deck.ts), so neither reward can feed itself,
  and the Dealer back stays something only sharing gets you.
- **Pay It Forward**, a daily goal: drop a card in a stack. Offered only to
  players who have a card they can drop.

## The card viewer

Card details shows the card large: drag to tilt it in 3D with a highlight that follows the tilt,
and tap to flip it to its back. Tilting with the phone's motion sensors needs `expo-sensors` (a new
native build) and isn't built yet.

## Not built yet

- **Cards won from stacks live only on the phone** that won them. They come back after a reinstall
  only once card backup exists.
- **Packs anyone can re-check** (pack number and DID signed into `birth`): not built.
- **Tilting with the phone's motion:** needs `expo-sensors` and a native build.
- **Play effects, themed card art from media storage, a store:** the catalogue has room for them.
