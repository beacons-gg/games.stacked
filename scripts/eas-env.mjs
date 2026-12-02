/**
 * An EAS environment's variables, as `{ NAME: value }`, read with eas-cli (the version in EAS_CLI,
 * or the latest). Needs EXPO_TOKEN, or a signed-in eas-cli. Shared by the update publisher
 * (scripts/publish-update.mjs) and the web image (scripts/release/web-build-args.mjs), so both bake in
 * the same values.
 */
import { execFileSync } from 'node:child_process';

export const EAS_CLI = process.env.EAS_CLI || 'eas-cli@latest';

export function easEnv(environment) {
  const out = execFileSync('npx', ['-y', EAS_CLI, 'env:list', environment, '--format', 'short'], { encoding: 'utf8' });
  return Object.fromEntries(
    out
      .split('\n')
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
}
