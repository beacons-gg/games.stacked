# Releasing

How the maintainers ship STACKED: store builds on EAS by hand, and JavaScript changes as
over-the-air updates, released by pushing a version tag. A fork needs its own EAS project (`npx eas-cli@latest init`) and its own bundle ids in
`app.json`.

## Build profiles and their servers

Builds and updates take the World's settings ([develop.md](develop.md#the-settings)) from **EAS
environment variables**, not from `eas.json`:

| Build profile | Update channel | EAS environment | Beacon server |
|---|---|---|---|
| `development` | `development` | development | the local Docker server, unless set |
| `preview` | `preview` | preview | `https://vnbm.beacons.gg` |
| `testflight` | `testflight` | preview | `https://vnbm.beacons.gg` |
| `production` | `production` | production | `https://vnbm.beacons.gg` |
| `production-apk` | `production` | production | `https://vnbm.beacons.gg` (an Android APK to sideload) |

To change a value:
`npx eas-cli@latest env:set --name EXPO_PUBLIC_BEACON_SERVERS --value https://… --environment production`.

A guard (`scripts/check-build-env.js`) fails any store build that would ship pointing at
`localhost`, at plain `http://`, or at nothing.

## The beta

STACKED is in the App Store, and store players are on the `production` channel: **every `v*` tag
reaches them**. TestFlight builds still use the same profile and channel. Still to do: move them to
the `testflight` channel, so updates can be tried before store players get them.

```bash
npx testflight          # eas build -p ios --submit; the first run asks for Apple credentials
```

Android testers install an APK. The `production-apk` profile is `production` built as an `.apk`
on the same `production` channel, so one update reaches iOS and Android alike:

```bash
npx eas-cli@latest build --profile production-apk --platform android
```

Testers open the build's page on expo.dev and install it, then get updates like iOS testers.
Build iOS and Android from the **same commit**, so both carry the same code.

## Google Play

Google Play takes an app bundle (`.aab`), which the `production` profile builds:

```bash
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest submit --profile production --platform android
```

`submit` uploads it to the internal testing track as a draft (`eas.json`): roll it out there in Play
Console, try it, then promote it to production. It needs a Google service account key, kept with EAS
(`npx eas-cli@latest credentials`).

Play signs with the same key as the APKs, given to it under Play app signing before the first public
release, so a phone with a sideloaded APK can update from Google Play and keep its cards. An update
over the air reaches both: they're on the same channel with the same runtime version.

## A new store build without native changes

New players run the JavaScript built into the store's version until the first update loads, so make
a new build now and then to catch up. Raise `version` in `app.json` (the App Store needs a higher
one; EAS counts the build numbers) and merge. Then release that commit by tag **before** building:
the app runs the newest of its built-in bundle and the published updates, so a build made after the
update has nothing to download on first start. Check first that the runtime versions are still the
live builds' ([The fingerprint](#the-fingerprint)).

## Over-the-air updates

A JavaScript-only change reaches installed builds as an update, and an update is a release: push a
version tag on main.

```bash
git tag v1.0.3            # the next version after the last tag
git push origin v1.0.3
```

Merges to main never publish anything. The tag starts `.github/workflows/release.yml`:

1. **Check.** `scripts/release/check-tag.sh`: the tag is `v<major>.<minor>.<patch>`, its commit is
   on main and contains the previous release's, it's the newest release, and it hasn't been
   released already. So older code can never be published over a newer update.
2. **Gate.** CI's own gate (`ci.yml`): the typecheck, lint and tests on the tagged commit.
3. **Update.** The tag check again, then `scripts/release/check-fingerprint.mjs` compares the
   commit's fingerprint with the latest builds on the `production` channel. If the native side
   moved, nothing is published and the run's summary names the builds to make first: make them,
   then re-run the failed jobs. Then `scripts/publish-update.mjs` checks the EAS environment's
   servers (`scripts/shipping-servers.js`, the same check the build hook runs), and publishes the
   update with the tag baked in.
4. **Release.** The GitHub Release for the tag, with notes from the pull requests merged since the
   last one.

Push the tag, and don't make the release on GitHub first: a tag that already has a release is
refused. A tag pushed while an older release still waits (for approval, say) replaces it, since
its commit contains the older one's. The eas-cli version the workflow runs is pinned in
`release.yml` (`EAS_CLI`).

The tags count releases and are separate from the version in `app.json`, which changes only with a
store build.

The repository needs, once:

- An `EXPO_TOKEN` secret: a robot token from expo.dev (Account settings → Access tokens) with access
  to the project. Put it in the `production` environment (Settings → Environments), so only the
  update job can read it, and only its two EAS steps get it.
- Optionally, required reviewers on that environment, so each release waits for a maintainer's
  approval before it publishes.

By hand, from a signed-in checkout, the same two steps are:

```bash
node scripts/release/check-fingerprint.mjs production
npm run update:production -- "Describe the change"
```

Once the channels are split, beta builds move to `npx testflight --profile testflight` and beta fixes to
`npm run update:testflight`, which refuses to publish until then.

How players get an update:

- The app checks for an update on every cold start, and when it returns to the foreground (at
  most every 30 minutes). It downloads in the background.
- It never restarts mid-game. The Play tab offers **Restart** instead.
- The bottom of the You tab shows a line such as `v1.0.0 · production · update 1a2b3c4d (v1.0.3)`: the
  store build's version, the channel, the update and its release, so players can say what they run.

To undo a bad update: `npx eas-cli@latest update:republish --branch production`, and choose the
last good update.

## The web build and the store's pages

The App Store's privacy policy and support URLs are pages of the app itself, so they're the same
in the app and on the web: `src/app/privacy.tsx` and `src/app/support.tsx`, served by the web build
at `https://stacked.beacons.gg/privacy` and `/support`.

The site's front page, `https://stacked.beacons.gg/`, is a landing page: plain HTML in
`deploy/web/landing`, added to the web image and served at `/` by its Caddyfile. The game starts at
`/play`. Keep it on the same origin: a web player's identity and cards are in that origin's browser
storage, and another domain would look like they were gone. `npm run web` doesn't serve the landing
page; run the Docker build to see it. Its App Store badge is Apple's
artwork and follows [their guidelines](https://developer.apple.com/app-store/marketing/guidelines/).

Every release tag also builds the web as a Docker image: the release workflow's `web` job builds
`deploy/web/Dockerfile` (Caddy serving the landing page at `/` and the export, every other path
that isn't a file answered with `index.html`) and pushes it to GHCR as `ghcr.io/beacons-gg/games.stacked/web:<version>` (`1.0.3`
for `v1.0.3`) and `:latest`. Its build args are the production EAS environment's `EXPO_PUBLIC_*` values, read by
`scripts/release/web-build-args.mjs` (which stops on one the Dockerfile doesn't take yet), plus the
tag; the image refuses the same bad servers as the update, and an empty trusted-minter list. It runs beside the update, not after
it: the web has no native side, so a release the fingerprint check stops still gets its web image.
The GitHub Release waits for both.

To host it behind a proxy that does HTTPS (Dokploy, say): an application from the image, with
`:latest` to follow releases or a version to pin one, serving port 80 (`SITE_ADDRESS` defaults to
plain HTTP on `:80`). The Beacon server must allow the site's origin in `BEACON_CORS_ORIGINS`
([develop.md](develop.md#the-web-build-in-docker)). The package is created private the first time;
make it public under the organisation's packages, or give the host a token that can read it.

When what leaves the device changes (a new server, a new kind of data, a new permission), change
the privacy page and its date in the same pull request.

## The fingerprint

Updates use the **fingerprint** runtime version: an update only reaches builds whose native side
matches it exactly. The release workflow checks it against the latest builds; to see it yourself:

```bash
npx expo-updates runtimeversion:resolve --platform ios
npx expo-updates runtimeversion:resolve --platform android
```

- **These change it:** native dependencies, anything in `app.json` but `version` (colours,
  permissions, plugins), the `package.json` scripts and the root `.gitignore`. An update published
  after such a change reaches no installed build until a new build ships, so batch those changes
  with the next build. That's why the operator tools run with `npx tsx scripts/...` and CI calls the
  existing scripts.
- **These don't:** `eas.json` (in `.fingerprintignore`), pure-JavaScript dependencies, and `version`
  in `app.json` (`fingerprint.config.js` hashes a fixed one), so a store build with no native change
  shares its updates with the one before it.
- **Local release builds** (`npx expo run:android --variant release`): `.fingerprintignore` keeps
  Gradle's in-place build output out of the fingerprint, which would otherwise never match a
  published update. An update applies only if it is newer than the bundle built into the app, so
  publish after building.

## What's in the build

Updates can't add native code, so the build carries every native module the World needs:

| Module | For | Permission (asked only when first used) |
|---|---|---|
| `@maplibre/maplibre-react-native` | The World map, on OpenFreeMap's tiles and dark style, recoloured (`src/world/map-style.ts`): no API key, OSM credited. The web uses `maplibre-gl` with the same style. | none |
| `expo-location` | What's near you, and the distance checks | Location while using the app. Never in the background. |
| `expo-camera` | QR codes at caches | Camera. No microphone. |
| `expo-notifications` | Local notifications only, no push | Notifications |
| `expo-audio` | Sound effects | none |
| `expo-clipboard` | Copying the recovery phrase | none |
| `expo-linear-gradient`, `react-native-svg` | Card effects and the drawn card backs | none |

The Face ID text from the secure-store plugin is switched off. The motion text stays: expo-location
links Core Motion, and Apple rejects a build without it (ITMS-90683), though STACKED never asks for
motion data. `tests/app-config.test.ts` guards both.
