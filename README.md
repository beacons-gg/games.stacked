[![STACKED: a poker roguelike for iOS, Android and the web. Build combinations. Stack multipliers. Break the score.](listing/images/banner.png)](https://beacons.gg/games/stacked)

> Build combinations. Stack multipliers. Break the score.

STACKED is a quick poker roguelike. Play poker hands against a rising score target, pick up
bonus cards that bend the rules, and build an engine that breaks the score. A run takes two to
five minutes, and every run plays differently.

Then take it outside. In Street Deal, every block of your town holds a card each day: walk to pick
them up and play the hand you built. In the World, everyone plays the same deck in community
challenges, players leave cards in stacks on the map for others to win, real places hold caches of
cards, and up to six players nearby team up in raids. The cards you collect are yours, and they make your next run
stronger.

<p>
  <img src="listing/images/1-scoring.png" width="32%" alt="A full house of kings and nines scoring 122 chips × 24 mult, for 2,928 points">
  <img src="listing/images/3-special-card.png" width="32%" alt="Round 3 cleared: pick one of three special cards, Glitch, Lucky Seven or Momentum">
  <img src="listing/images/5-world.png" width="32%" alt="Discover: a map of the park nearby, and the stacks of cards other players left near you">
</p>

STACKED is built on [Beacon](https://beacons.gg), an open server network for games played at real
places. It's both a game and an example of what can be built with Beacon. See
[STACKED on beacons.gg](https://beacons.gg/games/stacked).

## Play

STACKED is available [on the App Store](https://apps.apple.com/app/id6839084898) and
[on Google Play](https://play.google.com/store/apps/details?id=com.northctrl.stacked), and you can
[play it in your browser](https://stacked.beacons.gg/play).

## How it plays

- You hold 7 cards. Select up to 5 and play a poker hand, or discard and draw again.
- A hand scores **chips × multiplier**. The hand sets a base, each card that scores adds its chips, and
  your bonus cards fire one by one.
- Beat the round's target within 3 hands. You also get 2 discards.
- Clear a round, then pick 1 of 3 bonus cards. They stay for the rest of the run, and they
  combine: Mirror copies Wildfire, Echo retriggers your best card.
- Clear five rounds to win.

Not sure what a hand is worth? **Details**, under your hand, shows what's left in the deck, every
hand's value, and the cards you've selected scored step by step.

## The Arcade and the World

- **The Arcade** is the whole game. It needs no account, no location and no network, and a run
  picks up where you left off.
- **Street Deal.** Every block on the map holds a card today, the same for everyone. Walk to pick
  cards up, find bonus cards on ★ blocks, and play three hands a day. Then keep a card of your best
  hand, rarer the higher you scored, with a Street back found nowhere else. It's worked out on your
  phone, so it works on any street, and your location never leaves it.
- **Community challenges.** Everyone plays the same seeded deck, so scores are comparable.
  Finished runs add to a live shared total, and when it reaches the goal everyone who took part
  can claim a card, while they last.
- **Stacks.** Leave a spare card on the map. Players nearby win a card from the stack by playing a
  short run.
- **Card caches.** Real places hold a small supply of cards: one per player, while they last.
- **Raids.** Up to six players at one place play quick runs together to break the House before time
  runs out. When the party wins, everyone gets the same card.
- **Daily packs and objectives**, and a collection of card variants. Foil adds multiplier, Neon adds chips,
  Holo both, and more. Put up to five in your Arcade deck, where they replace the plain cards.

## Built on Beacon

Beacon holds the World and enforces its rules. STACKED is the game. There is no separate game
backend.

- **Every World feature is a room.** A challenge, a cache, a stack and a raid are each a Beacon room
  at a real place, with a policy the server enforces: when it opens and closes, who may add or take,
  and who gets a reward.
- **Cards are signed items.** A card you win is signed, so anyone can check where it came from, and
  a forged one names the account that made it.
- **Your identity is a key, not an account.** A phone makes one on first launch; a browser keeps it
  under a passphrase. The same recovery phrase works in any Beacon game.
- **Any server can hold the World.** STACKED reads every server in its list and writes to the one
  that covers the place. You can run your own: [doc/own-world.md](doc/own-world.md).

## Develop

Requires Node 24 and, for the World, Docker.

```bash
nvm use
npm install
npm run web        # in a browser; npm run android or npm run ios for a development build
npm test           # the tests, offline
npm run typecheck
npm run lint
npm run sim        # the balance simulator

docker compose -f tools/beacon-local/compose.yaml up -d --wait   # a local Beacon server on :3001
npm run world:place                                              # a challenge to play
```

See [doc/develop.md](doc/develop.md) for the rest.

Pull requests from outside contributors aren't accepted right now, but issues and bug reports are
welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue privately, see
[SECURITY.md](SECURITY.md).

## Documentation

| Document | Description |
| --- | --- |
| [doc/develop.md](doc/develop.md) | Running the game, the tests, the settings, the code's layout, the engine and balance |
| [doc/beacon.md](doc/beacon.md) | How STACKED uses Beacon: identity, signed cards, each feature's room, and what Beacon can't check |
| [doc/card-stacks.md](doc/card-stacks.md) | Stacks, copies, card backs and the rewards for sharing |
| [doc/raids.md](doc/raids.md) | Raids: passes, the House, and how every phone agrees on the result |
| [doc/street-deal.md](doc/street-deal.md) | Street Deal: the daily deal on every block, pickups, the hand, and the kept card |
| [doc/own-world.md](doc/own-world.md) | Running the World on a Beacon server of your own |
| [doc/releasing.md](doc/releasing.md) | Store builds, over-the-air updates and the fingerprint |

## Credits

The title font is Playfair Display (SIL Open Font License). Maps by [OpenFreeMap](https://openfreemap.org)
with [OpenStreetMap](https://www.openstreetmap.org/copyright) data (ODbL). The San Juan Islands card
back is drawn from [Natural Earth](https://www.naturalearthdata.com) (public domain).

## License

[Apache License 2.0](LICENSE). NorthCtrl LLC holds the copyright, as documented in [NOTICE](NOTICE).
