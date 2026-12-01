import { createWallet, signItemProvenance, walletMinter } from '@beaconsgg/identity';
import { describe, expect, it } from 'vitest';
import { checkStackItem, stackCell, stackLocation, PLAYING_WINDOW_MS, stackPolicy, summarizeStack } from '../stacks';

const alex = createWallet();
const mint = (birth: Record<string, unknown>, w = alex, unique = `u${Math.random()}`) => ({ unique, birth, mintedBy: signItemProvenance({ unique, birth }, walletMinter(w)), match: { class: 'card' } });
const foil7 = { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil', src: 'pack' };

describe('stack cards', () => {
  it('accepts a signed card and says who made it', () => {
    const c = checkStackItem(mint(foil7), []);
    expect(c).toMatchObject({ card: { rank: 7, suit: 'hearts', variant: 'foil' }, minter: alex.account.did, official: false });
  });

  it('refuses forged, unknown, ill-fitting and blocked cards', () => {
    const item = mint(foil7);
    expect(checkStackItem({ ...item, birth: { ...item.birth, variant: 'gilded' } }, [])).toBeNull();
    expect(checkStackItem(mint({ ...foil7, variant: 'rainbow' }), [])).toBeNull();
    expect(checkStackItem(mint({ ...foil7, variant: 'royal' }), [])).toBeNull(); // Royal is for J, Q, K only
    expect(checkStackItem(mint({ ...foil7, rank: 12, variant: 'royal' }), [])).not.toBeNull();
    expect(checkStackItem(mint(foil7), [alex.account.did])).toBeNull();
    expect(checkStackItem({ ...mint(foil7), match: { class: 'stone' } }, [])).toBeNull();
  });

  it('stacks sit at the center of a geohash-7 cell, not where the player stands', () => {
    const cell = stackCell({ lat: 47.6062, lng: -122.3321 });
    expect(cell).toHaveLength(7);
    const at = stackLocation(cell);
    expect(stackCell(at)).toBe(cell);
    expect(at).not.toEqual({ lat: 47.6062, lng: -122.3321 });
  });

  it('shows each card once, and counts other players playing for it recently', () => {
    const a = mint(foil7, alex, 'A');
    const now = 1_800_000_000_000;
    const view = summarizeStack(
      {
        id: 'stack1@local',
        location: { lat: 1, lng: 2 },
        state: {
          contents: [a, a, mint(foil7, alex, 'B')],
          reactions: [
            { by: 'did:x', kind: 'playing', at: (now - 60_000) / 1000 },
            { by: 'did:y', kind: 'playing', at: (now - PLAYING_WINDOW_MS - 60_000) / 1000 },
            { by: 'me', kind: 'playing', at: now / 1000 },
          ],
        },
      } as never,
      'me',
      now,
    );
    expect(view.cards.map((c) => c.unique)).toEqual(['A', 'B']);
    expect(view.playing).toBe(1);
  });

  it('counts playing reactions for the stack’s own ttl, or 15 minutes on an older stack', () => {
    const now = 1_800_000_000_000;
    const room = (policy?: unknown) =>
      ({ id: 's@local', location: { lat: 1, lng: 2 }, policy, state: { contents: [], reactions: [{ by: 'did:x', kind: 'playing', at: (now - 120_000) / 1000 }] } }) as never;
    expect(summarizeStack(room(stackPolicy({ playingSec: 60 })), null, now).playing).toBe(0);
    expect(summarizeStack(room(stackPolicy()), null, now).playing).toBe(1);
    expect(summarizeStack(room(undefined), null, now).playing).toBe(1);
    expect(stackPolicy().ops.react).toEqual({ role: 'public', ttl: '900s' });
  });

  it('leaves the reaction ttl out on a server before 1.2.0, which would refuse the stack', () => {
    expect(stackPolicy({ capabilities: ['policy:ops.ttl'] }).ops.react).toEqual({ role: 'public', ttl: '900s' });
    expect(stackPolicy({ capabilities: [] }).ops.react).toEqual({ role: 'public' });
  });
});
