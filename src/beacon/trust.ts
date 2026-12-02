import { verifyItemProvenance, verifyRoomProvenance } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { parseCardItem, WORLD_CONFIG, type RoomItem } from '@/world';
import type { OwnedCard } from '@/storage/collection';

/**
 * What STACKED trusts from a Beacon host: rewards and rooms count only when
 * signed by a configured operator (EXPO_PUBLIC_STACKED_TRUSTED_MINTERS).
 * A release build with none configured trusts nothing; a dev build falls back
 * to whoever placed the room, so local servers work without setup.
 */
export const IS_DEV = typeof __DEV__ === 'undefined' || __DEV__;

/** A server refused a signature: on web, the identity's session expired. */
export class SessionExpiredError extends Error {}

/** The error for a `badsig` refusal: the caller locks the identity so the player unlocks again. */
export const sessionExpired = () => new SessionExpiredError('Your session expired. Unlock your identity again to continue.');

export function isTrustedMinter(minter: string | undefined, roomPlacer?: string): boolean {
  if (!minter) return false;
  if (WORLD_CONFIG.trustedMinters.length) return WORLD_CONFIG.trustedMinters.includes(minter);
  return IS_DEV && (roomPlacer === undefined || minter === roomPlacer);
}

/** A reward counts only if its signature verifies and its minter is trusted. */
export function isTrustedReward(item: RoomItem, roomPlacer: string | undefined): boolean {
  if (!item.mintedBy || !verifyItemProvenance({ unique: item.unique, birth: item.birth }, item.mintedBy)) return false;
  return isTrustedMinter(item.mintedBy.id, roomPlacer ?? '');
}

/** A room counts only if its provenance (unique, type, policy) verifies and its minter is trusted. */
export function isTrustedRoom(room: Room): boolean {
  const mintedBy = (room as { mintedBy?: { id: string; sig: string } }).mintedBy;
  const unique = room.id.split('@')[0];
  if (!mintedBy || !verifyRoomProvenance({ unique, kind: room.type, policy: room.policy } as Parameters<typeof verifyRoomProvenance>[0], mintedBy)) return false;
  return isTrustedMinter(mintedBy.id);
}

export const placerOf = (room: Room | null) => (room as { mintedBy?: { id: string } } | null)?.mintedBy?.id;

/** A signed card reward as a collection entry, or null if it isn't a card. */
export function ownedFrom(item: RoomItem, room: string, source: string): OwnedCard | null {
  const card = parseCardItem(item.birth);
  if (!card) return null;
  return {
    unique: item.unique,
    rank: card.rank,
    suit: card.suit,
    variant: card.variant,
    back: card.back,
    room,
    source,
    minter: item.mintedBy?.id ?? '',
    acquiredAt: Date.now(),
  };
}
