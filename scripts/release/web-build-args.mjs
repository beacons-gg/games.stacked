#!/usr/bin/env node
/**
 * The web image's build args (deploy/web/Dockerfile), from an EAS environment: the same
 * EXPO_PUBLIC_* values the over-the-air update bakes in, refused for the same bad servers. Prints
 * `NAME=value` lines, as docker/build-push-action's `build-args` takes them.
 *
 *   node scripts/release/web-build-args.mjs production v1.0.3
 *
 * A new EXPO_PUBLIC_* variable must be added here and to the Dockerfile, or this stops: the web
 * would otherwise quietly build without it.
 */
import { easEnv } from '../eas-env.mjs';
import servers from '../shipping-servers.js';

/** EAS variable → the Dockerfile's build arg. */
const ARGS = {
  EXPO_PUBLIC_BEACON_SERVERS: 'BEACON_SERVERS',
  EXPO_PUBLIC_STACKED_TRUSTED_MINTERS: 'TRUSTED_MINTERS',
  EXPO_PUBLIC_STACKED_CHALLENGE_HOST: 'CHALLENGE_HOST',
  EXPO_PUBLIC_STACKED_BLOCKED_DIDS: 'BLOCKED_DIDS',
  EXPO_PUBLIC_STACKED_MAP_STYLE: 'MAP_STYLE',
};

const [environment, tag] = process.argv.slice(2);
if (!environment) {
  console.error('Usage: node scripts/release/web-build-args.mjs <environment> [release tag]');
  process.exit(1);
}

const vars = Object.fromEntries(Object.entries(easEnv(environment)).filter(([k]) => k.startsWith('EXPO_PUBLIC_')));
const unknown = Object.keys(vars).filter((k) => !(k in ARGS));
if (unknown.length) {
  console.error(`✘ EAS environment "${environment}" has ${unknown.join(', ')}, which the web image doesn't take yet: add it to ARGS here and to deploy/web/Dockerfile.`);
  process.exit(1);
}
const problem = servers.shippingServersProblem(vars.EXPO_PUBLIC_BEACON_SERVERS ?? '');
if (problem) {
  console.error(`✘ EAS environment "${environment}" has EXPO_PUBLIC_BEACON_SERVERS="${vars.EXPO_PUBLIC_BEACON_SERVERS ?? ''}": ${problem}.`);
  process.exit(1);
}

const args = Object.entries(vars).map(([k, v]) => `${ARGS[k]}=${v}`);
if (tag) args.push(`RELEASE_TAG=${tag}`);
process.stdout.write(args.join('\n') + '\n');
