import { canonicalJson } from '@beaconsgg/protocol-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnedCard } from '@/storage/collection';

/** Each phone's storage. Switching phones also resets every module, so nothing in memory carries over. */
let disk = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void disk.set(k, v),
    removeItem: async (k: string) => void disk.delete(k),
  },
}));

async function phone() {
  disk = new Map();
  vi.resetModules();
  return {
    backup: await import('@/backup/local'),
    merge: await import('@/backup/merge'),
    collection: await import('@/storage/collection'),
    deck: await import('@/storage/deck'),
    blocked: await import('@/storage/blocked'),
    raids: await import('@/storage/raids'),
    saves: await import('@/storage/saves'),
    shares: await import('@/storage/shares'),
    settings: await import('@/storage/settings'),
    disk,
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;

/** Run `fn` with this phone's storage in place. */
async function on<T>(p: Phone, fn: () => Promise<T>): Promise<T> {
  disk = p.disk;
  return fn();
}

const T = Date.parse('2026-12-11T10:00:00Z');
const card = (unique: string, acquiredAt = T): OwnedCard => ({ unique, origin: 'device', rank: 7, suit: 'hearts', variant: 'foil', room: '', source: 'Daily pack', minter: '', acquiredAt });
const stackCard = (unique: string): OwnedCard => ({
  ...card(unique),
  origin: 'stack',
  room: 'stack-1@a.test',
  minter: 'did:key:zOther',
  item: { unique, birth: { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' }, mintedBy: { id: 'did:key:zOther', sig: 'sig' } },
});
const uniques = (cards: OwnedCard[]) => cards.map((c) => c.unique).sort();

describe('a backup between two phones', () => {
  let a: Phone;
  let b: Phone;
  beforeEach(async () => {
    b = await phone();
    a = await phone();
  });

  it('a new phone gets everything, the old phone gets what the new one added, and both end up the same', async () => {
    const fromA = await on(a, async () => {
      await a.collection.addDeviceCards([card('pack-1'), card('pack-2')]);
      await a.collection.addStackCard(stackCard('won-1'));
      await a.collection.removeCard('pack-2'); // dropped in a stack
      await a.collection.loadAllCards(); // notes the copies held
      await a.deck.saveDeckAndBacks({ '5': 'foil' }, { '5': 'back-deco' }, T + 20);
      a.blocked.blockPlayer('did:key:zRude');
      for (let i = 0; i < 3; i++) await a.raids.recordWinForPass(T + 30);
      await a.saves.updateProfile((p) => ({ ...p, bestScore: 1234, runs: 7 }));
      await a.shares.recordDrop('pack-2-item', 'stack-1@a.test', { rank: 7, suit: 'hearts', variant: 'foil' }, T + 10);
      a.settings.updateSettings({ terms: 1 });
      return a.backup.readLocalSave();
    });
    expect(fromA.held.gone).toEqual({ 'pack-2': T }); // the dropped copy's own time

    await on(b, async () => {
      await b.collection.addDeviceCards([card('pack-9')]);
      const told = { cards: 0, deck: 0 };
      b.collection.subscribeCards(() => told.cards++);
      b.deck.subscribeDeckReplaced(() => told.deck++);
      expect(await b.backup.mergeIntoLocal(fromA)).toBe(true);
      expect(told.cards).toBeGreaterThan(0); // the deck screen shows the new cards
      expect(told.deck).toBe(1);
      expect(uniques(await b.collection.loadAllCards())).toEqual(['mystery:pack-2-item', 'pack-1', 'pack-9', 'won-1']);
      // The stack card keeps its signed item, so it can be dropped again from here.
      expect((await b.collection.loadStackCards())[0].item).toEqual(stackCard('won-1').item);
      expect(await b.deck.loadDeck()).toEqual({ '5': 'foil' });
      expect(await b.blocked.loadBlockChanges()).toMatchObject({ 'did:key:zRude': { blocked: true } });
      expect(await b.raids.loadRaidPasses()).toMatchObject({ wins: 0, passes: 1 });
      expect(await b.saves.loadProfile()).toMatchObject({ bestScore: 1234, runs: 7 });
      expect((await b.shares.loadShares()).map((s) => s.item)).toEqual(['pack-2-item']);
      expect((await b.settings.loadSettings()).terms).toBe(1);
    });

    const fromB = await on(b, () => b.backup.readLocalSave());
    await on(a, () => a.backup.mergeIntoLocal(fromB));
    const [nowA, nowB] = [await on(a, () => a.backup.readLocalSave()), await on(b, () => b.backup.readLocalSave())];
    expect(canonicalJson(nowA)).toBe(canonicalJson(nowB));
    expect(canonicalJson(nowB)).toBe(canonicalJson(b.merge.mergeSaves(fromA, fromB)));
  });

  it('merging the same backup again writes nothing new, and a card dropped on the other phone leaves this one', async () => {
    const before = await on(b, async () => {
      await b.collection.addDeviceCards([card('pack-1')]);
      return b.backup.readLocalSave();
    });
    await on(a, () => a.backup.mergeIntoLocal(before));
    const dropped = await on(a, async () => {
      await a.collection.removeCard('pack-1');
      return a.backup.readLocalSave();
    });
    await on(b, async () => {
      await b.backup.mergeIntoLocal(dropped);
      expect(await b.collection.loadAllCards()).toEqual([]);
      const once = canonicalJson(await b.backup.readLocalSave());
      expect(await b.backup.mergeIntoLocal(dropped)).toBe(false);
      expect(canonicalJson(await b.backup.readLocalSave())).toBe(once);
    });
  });

  it('an unblock on one phone wins over the older block on the other', async () => {
    const blocked = await on(a, async () => {
      a.blocked.blockPlayer('did:key:zX');
      return a.backup.readLocalSave();
    });
    const unblocked = await on(b, async () => {
      await b.backup.mergeIntoLocal(blocked);
      await new Promise((r) => setTimeout(r, 2));
      b.blocked.unblockPlayer('did:key:zX');
      return b.backup.readLocalSave();
    });
    await on(a, async () => {
      await a.backup.mergeIntoLocal(unblocked);
      expect((await a.blocked.loadBlockChanges())['did:key:zX'].blocked).toBe(false);
    });
  });

  it('a deck and passes saved before times were kept come across, and lose to any newer change', async () => {
    const old = await on(a, async () => {
      a.disk.set('stacked:deck', JSON.stringify({ '1': 'foil' }));
      a.disk.set('stacked:raids', JSON.stringify({ wins: 1, passes: 2, attempts: {}, joined: {}, pending: {} }));
      return a.backup.readLocalSave();
    });
    expect(old.deck?.at).toBe(1);
    expect(old.raids).toEqual({ at: 1, wins: 1, passes: 2 });
    await on(b, async () => {
      await b.backup.mergeIntoLocal(old);
      expect(await b.deck.loadDeck()).toEqual({ '1': 'foil' });
      expect(await b.raids.loadRaidPasses()).toEqual({ at: 1, wins: 1, passes: 2 });
      await b.deck.saveDeckAndBacks({ '1': 'neon' }, {}, T);
      await b.backup.mergeIntoLocal(old);
      expect(await b.deck.loadDeck()).toEqual({ '1': 'neon' });
    });
  });
});
