import { readJson, writeJson } from './kv';

/**
 * Pickup runs won and not yet spent: a win at a stack lets the player pick one
 * card there, even after leaving the screen or restarting the app. Spent when
 * a card is taken (or the stack is gone).
 */
const KEY = 'stack-wins';

type Wins = Record<string, { runId: string; wonAt: number }>;

export async function loadStackWin(stackId: string): Promise<{ runId: string; wonAt: number } | null> {
  return (await readJson<Wins>(KEY, {}))[stackId] ?? null;
}

export async function recordStackWin(stackId: string, runId: string, now = Date.now()): Promise<void> {
  const wins = await readJson<Wins>(KEY, {});
  if (!wins[stackId]) await writeJson(KEY, { ...wins, [stackId]: { runId, wonAt: now } });
}

export async function spendStackWin(stackId: string): Promise<void> {
  const { [stackId]: _spent, ...rest } = await readJson<Wins>(KEY, {});
  await writeJson(KEY, rest);
}
