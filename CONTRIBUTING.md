# Contributing

STACKED isn't taking pull requests from outside contributors right now. Issues are welcome:
open one to report a bug or to propose a change. Report a security problem in private, as
[`SECURITY.md`](SECURITY.md) says. Never open a public issue for one.

## Reporting a bug

Open an issue with the bug form. It asks where you play (iPhone, Android, a browser or a
checkout), the version line at the bottom of the home screen, and what happened. A screenshot
helps a lot.

Never put your recovery phrase or your web passphrase in an issue.

## Proposing a change

Say what the problem is and the change you have in mind. Balance lives in data
(`src/game/data`), and `npm run sim` shows what a change does to win rates
([`doc/develop.md`](doc/develop.md#balance)). A rule that matters between players belongs in a
room's policy, where the Beacon server enforces it, not only in the app
([`doc/beacon.md`](doc/beacon.md)). The server is game-agnostic, so a change to Beacon itself
goes to [beacons.gg](https://beacons.gg).

## Running it

[`doc/develop.md`](doc/develop.md) says how to run the game, the tests and a local Beacon
server. CI runs the gate on every push and pull request: `npm run typecheck`, `npm run lint`
and `npm test`. The tests need no network; the live-server tests run only when
`BEACON_TEST_SERVER` is set.

## How a change is made

The maintainers work in these steps:

1. The change is made on a branch off `main`.
2. The gate passes.
3. A code review pass and a simplify pass, with their findings fixed.
4. The docs that describe the change move with it.
5. The change goes up as a pull request. `main` takes changes only that way: CI's gate has to
   pass, and the pull request is squashed into one commit.
6. A release is a `v*` tag on `main`, which publishes an over-the-air update
   (`.github/workflows/release.yml`). Store builds are made by hand, as
   [`doc/releasing.md`](doc/releasing.md) says.

## License

STACKED is under the [Apache License 2.0](LICENSE).
