import { signItemProvenance, signRoomProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import { ulid } from 'ulid';
import { challengePolicy, type CardItemBirth, type ChallengeDefinition } from '@/world';

/**
 * Operator-side: the place params for a challenge room, with every reward
 * card minted (signed) by the operator. Used by `npm run world:place` and the
 * integration tests; players never place rooms.
 */
export function mintCards(operator: Wallet, card: CardItemBirth, supply: number) {
  return Array.from({ length: supply }, () => {
    const unique = ulid();
    const birth = { ...card };
    return { unique, birth, mintedBy: signItemProvenance({ unique, birth }, walletMinter(operator)) };
  });
}

export function challengePlacement(def: ChallengeDefinition, operator: Wallet, unique = def.room.unique) {
  const policy = challengePolicy(def);
  const pools = Object.fromEntries(def.rewards.map((t) => [t.pool, mintCards(operator, t.card, t.supply)]));
  return {
    type: 'challenge',
    unique,
    mintedBy: signRoomProvenance({ unique, kind: 'challenge', policy }, walletMinter(operator)),
    location: { lat: def.home.lat, lng: def.home.lng },
    policy,
    name: def.title,
    // One pool per reward tier (every Beacon release since 0.3.0 takes `initialPools`).
    initialPools: pools,
  };
}
