import { createWallet } from '@beaconsgg/identity';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: unknown[][] = [];
let replies: Record<string, () => Promise<{ ok: boolean; id?: string; error?: string }>> = {};
const client = {
  report: (origin: string, ...rest: unknown[]) => {
    calls.push([origin, ...rest.slice(1)]);
    return replies[origin]();
  },
};
const entry = (origin: string, capabilities: string[]) => ({ origin, descriptor: { capabilities }, verified: true });
let servers = [entry('https://a.test', ['reports']), entry('https://b.test', ['reports']), entry('https://old.test', [])];
vi.mock('../client', () => ({ getBeacon: async () => ({ client, servers }) }));
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
vi.mock('@beaconsgg/client-sdk', () => ({
  ApiError,
  serverHasCapability: (s: { descriptor: { capabilities: string[] } | null }, c: string) => !!s.descriptor?.capabilities.includes(c),
}));

const { reportPlayer, serversTakeReports } = await import('../reports');
const { SessionExpiredError } = await import('../trust');

describe('reports', () => {
  beforeEach(() => {
    calls.length = 0;
    replies = { 'https://a.test': async () => ({ ok: true, id: '01J' }), 'https://b.test': async () => ({ ok: true, id: '01K' }) };
    servers = [entry('https://a.test', ['reports']), entry('https://b.test', ['reports']), entry('https://old.test', [])];
  });

  it('goes only to the servers that take reports', async () => {
    expect(await serversTakeReports()).toBe(true);
    await reportPlayer(createWallet(), 'did:key:zBad', 'spam', '');
    expect(calls.map((c) => c[0])).toEqual(['https://a.test', 'https://b.test']);
    servers = [entry('https://old.test', [])];
    expect(await serversTakeReports()).toBe(false);
  });

  it('reports the player, signed, with the reason and the trimmed note', async () => {
    const r = await reportPlayer(createWallet(), 'did:key:zBad', 'hate', '  their name  ');
    expect(r).toEqual({ sent: 2, servers: 2, problem: null });
    expect(calls[0]).toEqual(['https://a.test', { type: 'player', did: 'did:key:zBad' }, 'hate', 'their name']);
  });

  it('counts a server that refuses or is down as not sent, and says why when none took it', async () => {
    replies['https://a.test'] = async () => ({ ok: false, error: 'rateLimited' });
    replies['https://b.test'] = async () => Promise.reject(new Error('NetworkError'));
    expect(await reportPlayer(createWallet(), 'did:key:zBad', 'spam', '')).toEqual({ sent: 0, servers: 2, problem: 'rateLimited' });
    replies['https://a.test'] = async () => Promise.reject(new Error('NetworkError'));
    expect((await reportPlayer(createWallet(), 'did:key:zBad', 'spam', '')).problem).toBe('unreachable');
    replies['https://b.test'] = async () => ({ ok: true });
    expect(await reportPlayer(createWallet(), 'did:key:zBad', 'spam', '')).toEqual({ sent: 1, servers: 2, problem: null });
  });

  it('tells a server in maintenance from one that can’t be reached', async () => {
    replies['https://a.test'] = async () => Promise.reject(new ApiError(503, 'locked', 'writeLocked'));
    replies['https://b.test'] = async () => Promise.reject(new Error('NetworkError'));
    expect((await reportPlayer(createWallet(), 'did:key:zBad', 'spam', '')).problem).toBe('writeLocked');
  });

  it('asks for a new unlock when the servers refuse the signature', async () => {
    replies['https://a.test'] = async () => ({ ok: false, error: 'badsig' });
    replies['https://b.test'] = async () => ({ ok: false, error: 'badsig' });
    await expect(reportPlayer(createWallet(), 'did:key:zBad', 'spam', '')).rejects.toBeInstanceOf(SessionExpiredError);
  });
});
