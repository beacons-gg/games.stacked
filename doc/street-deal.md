# Street Deal

Every block on the map holds a card each day, the same for everyone. Players walk to pick cards
up, build a hand on top of two private pocket cards, and play it with the bonus cards they find
on the streets: three hands a day. Then they keep one card of their best hand.

Street Deal needs no server: the whole deal is worked out on the phone from the block and the date,
so it works on any street in the world, and no position ever leaves the phone.

## The loop

1. **The streets are dealt.** Each block, a geohash-7 cell (about 150 m tall, narrower away from
   the equator), holds one face-up card for the day, the same on every phone. About 1 block in 8
   holds a ★ bonus card, and about 1 playing card in 20 is a shiny variant (a Foil 9♥ lying in the
   street). The streets are dealt again at the player's local midnight.
2. **Two pocket cards.** Each player starts the day with two cards of their own, drawn from the day
   and the install, like the hole cards in Texas Hold'em: the street is the shared cards.
3. **Walk and pick up.** A block's card can be picked up from inside the block or within 30 m of its
   edge (GPS wobble, and a block that's private land can be taken from the street beside it). The
   hand holds 7 cards and 5 bonus cards; when it's full, the player lets one go (a card let go
   counts as a discard, so Recycler and Double Down work). Each block once a day, and never two of
   the same card in the hand.
4. **Play.** Three plays a day. A play is up to five cards from the hand, scored with the special
   cards like any hand in a run. Played cards are gone, so the player walks on to build the next
   hand. The day's score is the total.
5. **Keep a card.** After the third play, the player keeps one card of the day's best hand. The
   day's score sets how rare its variant is; a shiny card found on the street keeps its own. Every
   kept card has the **Street** back, found nowhere else. Each card on offer carries a
   [seal](card-stacks.md#seals): new, a new back, or how many the player has.

Momentum never lies on the street: a Street Deal has no rounds to clear.

| Day's score | The kept card's variant |
| --- | --- |
| under 400 | Mostly common |
| 400 | Uncommon or better |
| 1,000 | Rare or better |
| 2,500 | Epic or better |

The tiers (`STREET_TIERS` in `src/world/street`) were tuned with `npx tsx scripts/street-sim.ts`,
which walks thousands of days with a sensible casual player. A walker who passes 5 blocks before
each play (about 25 minutes a day) reaches Uncommon or better on about half its days; one who passes
8 reaches Rare or better on about half, and Epic on 1 day in 14.

## The screen

`src/app/street.tsx` has two modes over one hand.

- **The street:** a map at street level with each block's card lying on it, with as much room as the
  screen can give it: the score, the next reward and the plays left are one row at the top, below the
  notch, Dynamic Island or camera hole (the safe area), and the bonus cards are small beside **PLAY A
  HAND** (a tap shows what they do). Blocks in reach glow gold, taken ones fade with a tick, and a
  gold **↑ FLUSH** over a card says the better combination it would bring into reach (`wouldMake`).
  Tapping a block opens a panel about it: what it holds, what it would make, how far it is and which
  way, and **PICK UP** or **SWAP**. With no block open, the panel shows only for what the player has
  to know. **BEST NOW** over the hand reads out the best hand the cards can play.
- **Zoomed out**, the cards get smaller, with a gold dot on one that would improve the hand. Only at
  the furthest zooms, where even those would touch, are they dots (`detailAt`): big ones would improve
  the hand, green ones are bonus cards the player doesn't have, tiny ones are the rest. The map always
  opens with cards. A tap on a block opens it at any zoom.
- **The table:** **PLAY A HAND** brings the score table up over the map with the best hand
  selected, and the hand scores step by step like a run (`useScoringSequence` and `SpecialCardRow`,
  shared with runs). Then it's back to the street.

Picked-up cards fly from the panel into the hand. A fuzzy fix (worse than ±75 m) or driving speed
(over 25 km/h, about 16 mph) pauses pickups, and the panel says why. At driving speed it also
offers **NOT DRIVING?**: a player on a bike or a passenger can turn the speed check off for the
rest of the day. Short phones get a compact layout so the
screen never scrolls.

The **Street Deal** tile, under Near you on the Play tab and first on the World tab, shows where the day stands: a new deal, the
plays left as pips, the score so far, the hand filling its seven places, a card to keep, or done until
midnight.

## Where it lives

- `src/world/street`: the deal, reach and speed, the day (`StreetSession`: the run, the blocks
  taken, the card kept) and which day to show (`currentSession`), whether a block can be picked up
  (`pickupProblem`) and picking it up (`takeBlock`), the best hand and route hints, the reward.
  Pure, and tested in `src/world/__tests__/street.test.ts`.
- `src/storage/street.ts`: the day on the phone, in one record, so a card never lands in the hand
  without its block being marked. A day with hands played stays until its card is kept, even past
  midnight.
- `src/hooks/use-street-deal.ts` and `use-street-position.ts`: the day's actions, and a
  foreground-only position watch that runs while the screen is open (it asks for permission only
  when the player taps for it). Development builds can tap a block and **DEV: GO** to stand on it.
- `src/components/street-map*.tsx`: the map on native (MapLibre React Native) and web (maplibre-gl).

A Street Deal day is a score-attack run with no deck: `createRun` with a starting `hand` and the
day's `plays`, and a card let go is `releaseCards`, the same bookkeeping a discard uses. The engine
plays and scores it like any other hand.

## Later

- A shared daily board per area, on Beacon: the day's scores in a room per geohash-5 district.
- Notifications: a new deal is on your streets.
