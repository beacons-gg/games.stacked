#!/usr/bin/env node
/**
 * The web image's build args (deploy/web/Dockerfile), from an EAS environment: the same
 * EXPO_PUBLIC_* values the over-the-air update bakes in, under the same names. Prints
 * `NAME=value` lines, as docker/build-push-action's `build-args` takes them. Every setting the
 * image takes is printed, empty when the environment lacks it, so the image's own checks (servers,
 * trusted minters) catch a missing one instead of a default standing in.
 *
 *   node scripts/release/web-build-args.mjs production
 *
 * A new EXPO_PUBLIC_* variable must be added here and to the Dockerfile, or this stops: the web
 * would otherwise quietly build without it. (The release tag comes from the workflow.)
 */
import { easEnv } from '../eas-env.mjs';

/** The settings deploy/web/Dockerfile takes as ARGs. */
const SETTINGS = [
  'EXPO_PUBLIC_BEACON_SERVERS',
  'EXPO_PUBLIC_STACKED_TRUSTED_MINTERS',
  'EXPO_PUBLIC_STACKED_CHALLENGE_HOST',
  'EXPO_PUBLIC_STACKED_BLOCKED_DIDS',
  'EXPO_PUBLIC_STACKED_MAP_STYLE',
];

const [environment] = process.argv.slice(2);
if (!environment) {
  console.error('Usage: node scripts/release/web-build-args.mjs <environment>');
  process.exit(1);
}

const vars = easEnv(environment);
const unknown = Object.keys(vars).filter((k) => k.startsWith('EXPO_PUBLIC_') && !SETTINGS.includes(k));
if (unknown.length) {
  console.error(`✘ EAS environment "${environment}" has ${unknown.join(', ')}, which the web image doesn't take yet: add it to SETTINGS here and to deploy/web/Dockerfile.`);
  process.exit(1);
}
process.stdout.write(SETTINGS.map((k) => `${k}=${vars[k] ?? ''}\n`).join(''));
