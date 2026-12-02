#!/usr/bin/env node
/**
 * The web build's settings, from an EAS environment: every EXPO_PUBLIC_* variable, as a shell file
 * the Dockerfile sources before `expo export` (a BuildKit secret, so it stays out of the image's
 * layers and history). The same values the over-the-air update bakes in, and the same check:
 * no server, localhost or plain http:// is refused.
 *
 *   node scripts/release/web-env.mjs production v1.0.3 > /tmp/stacked-web.env
 *
 * The release tag goes in as EXPO_PUBLIC_RELEASE_TAG, shown in Home's version line.
 */
import { easEnv } from '../eas-env.mjs';
import servers from '../shipping-servers.js';

const [environment, tag] = process.argv.slice(2);
if (!environment) {
  console.error('Usage: node scripts/release/web-env.mjs <environment> [release tag] > /tmp/stacked-web.env');
  process.exit(1);
}

const vars = Object.fromEntries(Object.entries(easEnv(environment)).filter(([k]) => k.startsWith('EXPO_PUBLIC_')));
if (tag) vars.EXPO_PUBLIC_RELEASE_TAG = tag;
const problem = servers.shippingServersProblem(vars.EXPO_PUBLIC_BEACON_SERVERS ?? '');
if (problem) {
  console.error(`✘ EAS environment "${environment}" has EXPO_PUBLIC_BEACON_SERVERS="${vars.EXPO_PUBLIC_BEACON_SERVERS ?? ''}": ${problem}.`);
  process.exit(1);
}
// Single-quoted for the shell, with any ' inside closed and reopened.
const quote = (v) => `'${v.replaceAll("'", "'\\''")}'`;
process.stdout.write(Object.entries(vars).map(([k, v]) => `export ${k}=${quote(v)}\n`).join(''));
