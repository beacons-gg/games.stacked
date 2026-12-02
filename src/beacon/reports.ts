import { serverHasCapability } from '@beaconsgg/client-sdk';
import type { Wallet } from '@beaconsgg/identity';
import { REPORTS_MARKER, type ReportReason } from '@beaconsgg/protocol-types';
import { getBeacon } from './client';

/**
 * Reporting a player to the people who run STACKED's servers (Beacon 1.6+,
 * servers that list the `reports` capability). A report is signed by the
 * reporter and lands in the server's Moderation → Reports queue, where an
 * operator can block the reported account. The server tells nobody else,
 * the reported player included.
 */

/** The servers that take reports: the ones a player report goes to. */
export async function reportServers(): Promise<string[]> {
  const { servers } = await getBeacon();
  return servers.filter((s) => serverHasCapability(s, REPORTS_MARKER)).map((s) => s.origin);
}

export interface ReportOutcome {
  /** How many servers recorded the report. */
  sent: number;
  /** How many servers it went to. */
  servers: number;
  /** A refusal code (`rateLimited`, `full`, `denied`, `invalid`…) or 'unreachable', when none recorded it. */
  problem: string | null;
}

/**
 * Report a player to every server that takes reports. Reporting the same
 * player again while the report is open replaces its reason and note. Never
 * throws: a server that can't be reached counts as not sent.
 */
export async function reportPlayer(wallet: Wallet, did: string, reason: ReportReason, note: string): Promise<ReportOutcome> {
  const { client } = await getBeacon();
  const origins = await reportServers();
  const results = await Promise.all(
    origins.map((o) => client.report(o, wallet, { type: 'player', did }, reason, note.trim()).catch(() => null)),
  );
  const sent = results.filter((r) => r?.ok).length;
  const refusal = results.find((r) => r && !r.ok)?.error;
  return { sent, servers: origins.length, problem: sent ? null : (refusal ?? 'unreachable') };
}
