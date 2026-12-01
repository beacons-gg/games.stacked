#!/usr/bin/env node
/**
 * Did the native side move? Compares this checkout's runtime version (the fingerprint) on iOS and
 * Android with the latest finished build on a channel. Equal on both: an update published to that
 * channel now reaches the latest builds, so exit 0. Players still on an older build with another
 * runtime don't get it until they install the latest one. Different, or no build yet: the update
 * couldn't reach the latest builds, so exit 1 with the builds to make first.
 *
 * EAS_CLI picks the eas-cli version (the release workflow pins one); by hand it's the latest.
 *
 *   node scripts/release/check-fingerprint.mjs [channel]     (default: production)
 *
 * The release workflow runs it before publishing; run it by hand before `npm run update:production`
 * too. Needs a signed-in eas-cli (EXPO_TOKEN in CI).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const channel = process.argv[2] ?? 'production';
// The builds that put binaries on each channel, named in the failure so it says what to run.
const BUILDS = {
  production: [
    'npx testflight   # iOS: the production profile, built and sent to TestFlight',
    'npx eas-cli@latest build --profile production-apk --platform android',
  ],
};
const EAS_CLI = process.env.EAS_CLI || 'eas-cli@latest';
const builds = BUILDS[channel] ?? [`npx eas-cli@latest build --profile <the profile on the ${channel} channel> --platform all`];

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const lastJson = (out) => JSON.parse(out.trim().split('\n').pop());
// In GitHub Actions: annotations and the run's summary. Locally: plain lines.
const note = (level, msg) => console.log(process.env.GITHUB_ACTIONS ? `::${level}::${msg}` : `${level}: ${msg}`);
const summary = (lines) => process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');

let moved = false;
let missing = false;
for (const platform of ['ios', 'android']) {
  const here = lastJson(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform])).runtimeVersion;
  const [latest] = JSON.parse(
    run('npx', ['-y', EAS_CLI, 'build:list', `--platform=${platform}`, `--channel=${channel}`, '--status=finished', '--limit=1', '--json', '--non-interactive']),
  );
  const built = latest?.runtime?.version;
  if (!built) {
    note('warning', `No finished ${platform} build on the ${channel} channel, so no installed build could take an update.`);
    missing = true;
  } else if (built !== here) {
    note('error', `The ${platform} fingerprint moved: this commit is ${here}, the latest ${channel} build runs ${built}.`);
    moved = true;
  } else {
    console.log(`${platform}: unchanged (${here})`);
  }
}

if (!moved && !missing) {
  console.log(`The native side is unchanged: an update reaches the latest builds on ${channel}.`);
  process.exit(0);
}
const heading = moved ? `The native side moved, so don't publish to ${channel}` : `No build on ${channel} yet, so don't publish`;
const advice = "An update published now couldn't reach the latest builds. Make the builds first, then publish (in CI: re-run this release's failed jobs):";
console.log(`\n${heading}.\n${advice}\n${builds.map((b) => `  ${b}`).join('\n')}`);
summary([`## ${heading}`, advice, '```', ...builds, '```']);
process.exit(1);
