/**
 * Profiles with real signatures against fake servers: what we publish must
 * verify, carry forward what other devices and games put there, and build on
 * the newest copy.
 */
import { authorizeDevice, buildProfile, createDevice, createWallet, profileAppDataServers, verifyProfile, type Wallet } from '@beaconsgg/identity';
import { createClient } from '@beaconsgg/client-sdk';
import type { ProfileDoc } from '@beaconsgg/protocol-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

/**
 * Servers that keep the highest version they're sent, like Beacon's: the World's two, and
 * c.test, which only keeps saves (another game's, or the player's card backup elsewhere).
 */
const stores: Record<string, Map<string, ProfileDoc>> = { 'https://a.test': new Map(), 'https://b.test': new Map(), 'https://c.test': new Map() };
const WORLD = ['https://a.test', 'https://b.test'];
let down = new Set<string>();

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The two profile routes, on the real SDK client: what it reads, merges and signs is the SDK's own. */
const wire = async (url: string, init: { method?: string; body?: string } = {}) => {
  const { origin, pathname } = new URL(url);
  if (down.has(origin)) throw new Error('NetworkError');
  const store = stores[origin];
  if (init.method === 'POST' && pathname === '/profiles') {
    const doc = JSON.parse(init.body!) as ProfileDoc;
    if (!verifyProfile(doc)) return reply(400, { ok: false, error: 'invalid', message: 'bad signature' });
    const held = store.get(doc.id);
    if (held && held.version >= doc.version) return reply(409, { ok: false, error: 'stale', message: 'older', version: held.version });
    store.set(doc.id, doc);
    return reply(200, { ok: true });
  }
  const held = store.get(decodeURIComponent(pathname.replace('/profiles/', '')));
  return held ? reply(200, held) : reply(404, { ok: false, error: 'unknownProfile', message: 'none' });
};
const client = createClient({ game: 'stacked', fetch: wire });
vi.mock('../client', () => ({
  getBeacon: async () => ({ client, servers: WORLD.map((origin) => ({ origin, descriptor: null, verified: true })) }),
}));

const { cleanName, getProfile, publishProfile, readProfile } = await import('../profiles');

/** A web session: a fresh device whose authorization expires. */
function sessionOf(w: Wallet): Wallet {
  const device = createDevice();
  return { account: w.account, device, auth: authorizeDevice(w.account, device.did, { expires: new Date(Date.now() + 86_400_000).toISOString() }) };
}

describe('profiles', () => {
  beforeEach(() => {
    mem.clear();
    down = new Set();
    Object.values(stores).forEach((s) => s.clear());
  });

  it('cleans names: no invisible characters, one line, 24 characters at most', () => {
    expect(cleanName('  Zoe\u202e  the\n\u200bGreat  ')).toBe('Zoe the Great');
    expect(Array.from(cleanName('🦊'.repeat(40)))).toHaveLength(24);
    expect(cleanName('\u0000\u2028\ufeff')).toBe('');
  });

  it('reads an emoji or image avatar, and ignores anything else', () => {
    const w = createWallet();
    const doc = (avatar: string) => buildProfile(w.account, { devices: [], displayName: 'Zoe', avatar });
    expect(readProfile(doc('emoji:🦊'))).toMatchObject({ name: 'Zoe', emoji: '🦊', imageUrl: null, avatar: 'emoji:🦊' });
    expect(readProfile(doc('image:abc@a.test'), (id) => `https://a.test/media/${id}`)).toMatchObject({ emoji: null, imageUrl: 'https://a.test/media/abc@a.test' });
    expect(readProfile(doc('javascript:alert(1)'))).toMatchObject({ emoji: null, imageUrl: null, avatar: null });
  });

  it('hides an offensive name or emoji avatar, whichever game set it', () => {
    const w = createWallet();
    const rude = readProfile(buildProfile(w.account, { devices: [], displayName: 'F u c k', avatar: 'emoji:🖕' }));
    expect(rude).toMatchObject({ name: null, emoji: null, avatar: null });
    expect(readProfile(buildProfile(w.account, { devices: [], displayName: 'Zoe', avatar: 'emoji:SHIT' }))).toMatchObject({ name: 'Zoe', emoji: null });
  });

  it('retires this device when the identity is deleted here', async () => {
    const w = createWallet();
    await publishProfile(w, { name: 'Zoe', avatar: null });
    await publishProfile(w, { name: '', avatar: null }, true);
    const doc = stores['https://a.test'].get(w.account.did)!;
    expect(verifyProfile(doc)).toBe(true);
    expect(doc.displayName).toBeUndefined();
    expect(doc.devices.map((d) => d.key)).toEqual([]);
    expect(doc.revoked).toEqual([w.device.did]);
  });

  it('refuses to publish an offensive name', async () => {
    const w = createWallet();
    await expect(publishProfile(w, { name: 'sh1t', avatar: null })).rejects.toThrow(/isn’t allowed/);
    expect(stores['https://a.test'].size).toBe(0);
  });

  it('publishes a signed profile to every server, and finds it again', async () => {
    const w = createWallet();
    const r = await publishProfile(w, { name: 'Zoe', avatar: 'emoji:🦊' });
    expect(r).toMatchObject({ saved: 2, servers: 2, profile: { name: 'Zoe', emoji: '🦊', version: 1 } });
    for (const origin of WORLD) {
      const doc = stores[origin].get(w.account.did)!;
      expect(verifyProfile(doc)).toBe(true);
      // A phone's own device is listed (it doesn't expire).
      expect(doc.devices.map((d) => d.key)).toEqual([w.device.did]);
    }
    expect(await getProfile(w.account.did, 0)).toMatchObject({ name: 'Zoe', emoji: '🦊' });
  });

  it('finds a profile another device or game published, and builds on it', async () => {
    const phone = createWallet();
    const other = createDevice();
    const elsewhere = buildProfile(phone.account, {
      version: 7,
      devices: [{ did: other.did, auth: authorizeDevice(phone.account, other.did) }],
      displayName: 'Zoe from Elsewhere',
      avatar: 'emoji:🐙',
      handles: ['zoe@a.test'],
      services: [{ type: 'mailbox', endpoint: 'a.test' }],
    });
    stores['https://b.test'].set(phone.account.did, elsewhere);

    expect(await getProfile(phone.account.did, 0)).toMatchObject({ name: 'Zoe from Elsewhere', emoji: '🐙', version: 7 });

    const web = sessionOf(phone);
    const r = await publishProfile(web, { name: 'Zoe', avatar: 'emoji:🐙' });
    expect(r.saved).toBe(2);
    const doc = stores['https://a.test'].get(phone.account.did)!;
    expect(doc.version).toBe(8);
    expect(verifyProfile(doc)).toBe(true);
    expect(doc.handles).toEqual(['zoe@a.test']);
    expect(doc.services).toEqual([{ type: 'mailbox', endpoint: 'a.test' }]);
    // The other device stays; a browser session is never listed.
    expect(doc.devices.map((d) => d.key)).toEqual([other.did]);
  });

  it('keeps the app data servers another game chose, and reaches them too', async () => {
    const w = createWallet();
    const chosen = buildProfile(w.account, { version: 3, devices: [], displayName: 'Zoe', appData: { game: 'elsewhere', servers: ['https://c.test'] } });
    stores['https://a.test'].set(w.account.did, chosen);
    const r = await publishProfile(w, { name: 'Zoe 2', avatar: null });
    expect(r).toMatchObject({ saved: 2, servers: 2, status: 'published' });
    for (const s of Object.values(stores)) {
      const doc = s.get(w.account.did)!;
      expect(doc.version).toBe(4);
      expect(profileAppDataServers(w.account, doc, 'elsewhere')).toEqual(['https://c.test']);
    }
    // A saves server that misses a change (a device retired, say) isn't "everywhere".
    down = new Set(['https://c.test']);
    expect(await publishProfile(w, { name: '', avatar: null }, true)).toMatchObject({ saved: 2, servers: 2, status: 'partial' });
  });

  it('fetching your own profile holds its signed copy: a change while only an old server answers keeps it', async () => {
    const w = createWallet();
    stores['https://a.test'].set(w.account.did, buildProfile(w.account, { version: 5, devices: [], displayName: 'Zoe', handles: ['zoe@a.test'] }));
    stores['https://b.test'].set(w.account.did, buildProfile(w.account, { version: 3, devices: [], displayName: 'Old Zoe' }));
    await getProfile(w.account.did, 0, true);
    down = new Set(['https://a.test']);
    await publishProfile(w, { name: 'New Zoe', avatar: null });
    const doc = stores['https://b.test'].get(w.account.did)!;
    expect(doc).toMatchObject({ version: 6, displayName: 'New Zoe', handles: ['zoe@a.test'] });
  });

  it('a build that never held the signed copy still beats a server with an old one', async () => {
    const w = createWallet();
    stores['https://a.test'].set(w.account.did, buildProfile(w.account, { version: 5, devices: [], displayName: 'Zoe' }));
    stores['https://b.test'].set(w.account.did, buildProfile(w.account, { version: 3, devices: [], displayName: 'Old Zoe' }));
    // Seen at version 5 (the profile cache), then only b.test answers.
    expect(await getProfile(w.account.did, 0)).toMatchObject({ version: 5 });
    down = new Set(['https://a.test']);
    const r = await publishProfile(w, { name: 'New Zoe', avatar: null });
    expect(r.profile).toMatchObject({ name: 'New Zoe' });
    expect(stores['https://b.test'].get(w.account.did)!.version).toBeGreaterThan(5);
  });

  it('a server that missed a change can’t undo it: the copy held here is newer', async () => {
    const w = createWallet();
    await publishProfile(w, { name: 'Zoe', avatar: null });
    down = new Set(['https://b.test']);
    await publishProfile(w, { name: 'Zoe 2', avatar: null });
    // a.test loses its copy, and only b.test (still on version 1) answers.
    stores['https://a.test'].clear();
    down = new Set(['https://a.test']);
    const r = await publishProfile(w, { name: 'Zoe 3', avatar: null });
    expect(r.profile).toMatchObject({ name: 'Zoe 3', version: 3 });
    expect(stores['https://b.test'].get(w.account.did)!.version).toBe(3);
  });

  it('clears the name and avatar when they are left empty', async () => {
    const w = createWallet();
    await publishProfile(w, { name: 'Zoe', avatar: 'emoji:🦊' });
    const r = await publishProfile(w, { name: '   ', avatar: null });
    expect(r.profile).toMatchObject({ name: null, emoji: null, version: 2 });
    expect(stores['https://a.test'].get(w.account.did)).not.toHaveProperty('displayName');
  });

  it('a server that is down does not stop the save', async () => {
    const w = createWallet();
    down = new Set(['https://b.test']);
    expect(await publishProfile(w, { name: 'Zoe', avatar: null })).toMatchObject({ saved: 1, servers: 2 });
    down = new Set(Object.keys(stores));
    expect(await publishProfile(w, { name: 'Zoe 2', avatar: null })).toMatchObject({ saved: 0 });
  });

  it('no profile anywhere: null, and the cache remembers that', async () => {
    const w = createWallet();
    expect(await getProfile(w.account.did, 0)).toBeNull();
    expect(JSON.parse(mem.get('stacked:profiles')!)[w.account.did].profile).toBeNull();
  });
});
