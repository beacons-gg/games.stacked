/**
 * Runs the Beacon smoke test from Node against a local server.
 *
 *   docker compose -f tools/beacon-local/compose.yaml up -d --wait
 *   npm run beacon:smoke                     # or: -- http://host:3001
 */
import { runSmoke } from '../src/beacon/smoke';

const serverUrl = process.argv[2] ?? 'http://localhost:3001';
async function main() {
  // Every run places a permanent test room; keep them off shared servers players use.
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(serverUrl) && process.env.STACKED_ALLOW_SMOKE !== '1') {
    throw new Error(`Refusing to place smoke-test rooms on ${serverUrl}. Set STACKED_ALLOW_SMOKE=1 if you really mean it.`);
  }
  const steps = await runSmoke({
    serverUrl,
    log: (s) =>
      console.log(`${s.ok ? '✔' : '✘'} ${s.name.padEnd(44)} ${String(s.ms).padStart(5)} ms  ${s.detail ?? ''}`),
  });
  const failed = steps.filter((s) => !s.ok);
  console.log(failed.length ? `\n${failed.length} step(s) failed` : `\nall ${steps.length} steps passed`);
  process.exit(failed.length ? 1 : 0);
}

void main();
