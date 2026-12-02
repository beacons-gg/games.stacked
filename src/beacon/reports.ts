import { ApiError, serverHasCapability } from '@beaconsgg/client-sdk';
import type { Wallet } from '@beaconsgg/identity';
import { REPORTS_MARKER, type ReportReason } from '@beaconsgg/protocol-types';
import { getBeacon } from './client';
import { SessionExpiredError } from './trust';

/**
 * Reporting a player to the people who run STACKED's servers: Beacon reports
 * (servers from Beacon 1.5, which list the `reports` capability; client SDK
 * 1.6+). A report is signed by the reporter and lands in the server's
 * Moderation → Reports queue, where an operator can block the reported
 * account. The server tells nobody else, the reported player included.
 */

/** True when some configured server takes reports (they're where a player report goes). */
export async function serversTakeReports(): Promise<boolean> {
  const { servers } = await getBeacon();
  return servers.some((s) => serverHasCapability(s, REPORTS_MARKER));
}

export interface ReportOutcome {
  /** How many servers recorded the report. */
  sent: number;
  /** How many servers it went to. */
  servers: number;
  /**
   * When none recorded it, why: a refusal code (`rateLimited`, `full`, `denied`, `invalid`…),
   * `writeLocked` (a server in maintenance) or `unreachable`.
   */
  problem: string | null;
}

/**
 * Report a player to every server that takes reports. Reporting the same
 * player again while the report is open replaces its reason and note.
 * Throws SessionExpiredError when a server refuses the signature (a browser
 * session that expired), so the caller can lock for a new unlock; never
 * throws otherwise.
 */
export async function reportPlayer(wallet: Wallet, did: string, reason: ReportReason, note: string): Promise<ReportOutcome> {
  const { client, servers } = await getBeacon();
  const origins = servers.filter((s) => serverHasCapability(s, REPORTS_MARKER)).map((s) => s.origin);
  const results = await Promise.all(
    origins.map((o) =>
      client.report(o, wallet, { type: 'player', did }, reason, note.trim()).catch((err: unknown) =>
        // A locked server throws rather than refusing; anything else thrown is the network.
        err instanceof ApiError && err.code === 'writeLocked' ? { ok: false, error: 'writeLocked' } : null,
      ),
    ),
  );
  const sent = results.filter((r) => r?.ok).length;
  const refusal = results.find((r) => r && !r.ok)?.error;
  if (!sent && refusal === 'badsig') throw new SessionExpiredError('Your session expired. Unlock your identity again to continue.');
  return { sent, servers: origins.length, problem: sent ? null : (refusal ?? 'unreachable') };
}
