# Security

Please don't report a security problem in a public issue. Report it privately instead: on
GitHub, open the repository's **Security** tab, then **Report a vulnerability**. We'll answer
there, and say when a fix is out.

## What counts

- **A player's identity.** Leaking a recovery phrase, a phone's key or the web vault's contents,
  getting around the web passphrase, or making the app sign something the player didn't ask for.
- **Cards that shouldn't be trusted.** The app accepting a challenge or cache reward that a
  trusted operator didn't sign, a card whose signature doesn't check out, or a card from a
  blocked account (`src/beacon/trust.ts`, `EXPO_PUBLIC_STACKED_BLOCKED_DIDS`).
- **Text from other players.** A name, profile or card from another player that breaks a screen,
  takes over a link or runs code, in the app or in the web build.
- **The builds.** Anything that could put something into a store build, an update or the web
  image that isn't from this repository, or point a release build at a server it shouldn't use.

## What doesn't

- **Beacon itself.** The World lives on Beacon servers, which hold the rooms and enforce their
  policies. A problem in a Beacon server or its SDK goes to [beacons.gg](https://beacons.gg).
- **The rules the app keeps.** The server never runs game logic, so a changed app can get past
  these. That's known and on purpose:
  - scores sent to a challenge or a raid (players report them, and the app says so),
  - the distance checks for caches, stacks and raids, and the cache QR check,
  - the two rounds that win a card from a stack,
  - cards, packs, objectives and progress kept on the device.

  Where a cheat reaches other players, such as dropping one card into two stacks, the answer is
  blocking that account on the server, not a change to the app.
- **Reading the seeds.** Challenge decks, packs and raid rewards come from seeds in this source.
  Reading them can tell you what a deal holds, but a challenge deck is the same for everyone and
  the rest only affects your own game.

## For players

Your recovery phrase is your identity. Nobody working on STACKED will ever ask for it. Don't
paste it, or your web passphrase, into an issue, a report or a chat.
