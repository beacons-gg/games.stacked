#!/usr/bin/env node
/**
 * Publish an over-the-air update to a channel, always with that channel's EAS
 * environment (eas.json build env is NOT applied to `eas update`; EXPO_PUBLIC_*
 * values are inlined from the EAS environment at bundling time).
 *
 *   npm run update:production -- "Fix scoring animation"   (everyone: App Store players and testers)
 *   npm run update:testflight -- "…"   (once TestFlight builds use their own channel)
 *
 * The release workflow (.github/workflows/release.yml) runs it for each `v*` tag, with the tag as
 * the message and EXPO_PUBLIC_RELEASE_TAG set, which `eas update` passes through into the bundle.
 * EAS_CLI picks the eas-cli version (the workflow pins one); by hand it's the latest.
 *
 * Refuses to publish if the environment would point the app at localhost,
 * plain http:// or no server, which would cut every player off the World.
 * Only JS/assets ship this way; native changes need a new build (the
 * fingerprint runtime version keeps an update off builds it doesn't fit).
 */
import { execFileSync } from 'node:child_process';
import { EAS_CLI, easEnv } from './eas-env.mjs';
import servers from './shipping-servers.js';

const CHANNEL_ENV = { testflight: 'preview', preview: 'preview', production: 'production' };
const [channel, ...rest] = process.argv.slice(2);
const message = rest.join(' ').trim();
const environment = CHANNEL_ENV[channel];
if (!environment || !message) {
  console.error(`Usage: node scripts/publish-update.mjs <${Object.keys(CHANNEL_ENV).join('|')}> "<message>"`);
  process.exit(1);
}
// Until the channels are split, TestFlight builds come from the production profile and listen on
// "production", like the App Store's; nothing listens on "testflight" yet, so an update there would reach no one.
if (channel === 'testflight' && process.env.STACKED_TESTFLIGHT_CHANNEL !== '1') {
  console.error('✘ No build listens on "testflight" yet: beta builds use "production", and an update there reaches App Store players too (doc/releasing.md).');
  process.exit(1);
}

const vars = easEnv(environment);
const beaconServers = vars.EXPO_PUBLIC_BEACON_SERVERS ?? '';
const problem = servers.shippingServersProblem(beaconServers);
if (problem) {
  console.error(`✘ EAS environment "${environment}" has EXPO_PUBLIC_BEACON_SERVERS="${beaconServers}": ${problem}. Fix it with eas env:set first.`);
  process.exit(1);
}
console.log(`Publishing to channel "${channel}" with environment "${environment}" (servers: ${beaconServers})`);
// --clear-cache: Metro caches inlined EXPO_PUBLIC_* values, so a local dev
// session against localhost could otherwise leak into the published bundle.
const ci = process.env.CI ? ['--non-interactive'] : [];
execFileSync('npx', ['-y', EAS_CLI, 'update', '--channel', channel, '--environment', environment, '--message', message, '--clear-cache', ...ci], {
  stdio: 'inherit',
});
