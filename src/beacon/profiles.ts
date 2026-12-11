import { mediaUrl, registryOf, type ProfileUpdate } from '@beaconsgg/client-sdk';
import { acceptProfile, bestVerifiedProfile, type Wallet } from '@beaconsgg/identity';
import type { ProfileDoc } from '@beaconsgg/protocol-types';
import { readJson, serialQueue, writeJson } from '@/storage/kv';
import { WORLD_CONFIG } from '@/world/config';
import { getBeacon } from './client';
import { isAcceptableEmoji, isOffensive } from './moderation';

/**
 * Players' public Beacon profiles: the name and avatar they chose, signed by
 * their identity and published to every server we know. Any Beacon game can
 * set them, so a player who already has a profile elsewhere shows up with it.
 *
 * Everything here is best-effort and cached: a server being down shows the
 * generated nickname (playerNickname), never an error, and the Arcade never
 * waits on it.
 */
export interface PlayerProfile {
  name: string | null;
  /** A single emoji, from an `emoji:` avatar. */
  emoji: string | null;
  /** A download URL, from an `image:<hash>@host` avatar. */
  imageUrl: string | null;
  /** The avatar as published (`emoji:…` or `image:…`), to keep it when only the name changes. */
  avatar: string | null;
  version: number;
}

/** How long a cached profile is trusted before it's fetched again. */
const OTHERS_MAX_AGE = 6 * 60 * 60 * 1000;
const KEEP = 300;
export const STORE_KEY = 'profiles';
export const MAX_NAME_LENGTH = 24;

interface Cached {
  profile: PlayerProfile | null;
  fetchedAt: number;
}

const cache = new Map<string, Cached>();
const inflight = new Map<string, Promise<PlayerProfile | null>>();
const listeners = new Set<() => void>();
let loaded: Promise<void> | null = null;

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeProfiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Profiles loaded from the saved cache, not yet checked: the cache may predate
 * the checks (or a newer word list). Each is checked when first used, so a
 * large cache costs nothing at startup.
 */
const unscreened = new Set<string>();

function cached(did: string): Cached | undefined {
  const hit = cache.get(did);
  if (hit && unscreened.delete(did)) hit.profile = screen(hit.profile);
  return hit;
}

/** The cached profile, if any (undefined: never looked up). */
export function cachedProfile(did: string): PlayerProfile | null | undefined {
  return cached(did)?.profile;
}

function loadStore() {
  if (!loaded) {
    loaded = readJson<Record<string, Cached>>(STORE_KEY, {}).then((saved) => {
      for (const [did, entry] of Object.entries(saved)) {
        if (cache.has(did)) continue;
        cache.set(did, entry);
        unscreened.add(did);
      }
      emit();
    });
  }
  return loaded;
}

function saveStore() {
  const newest = [...cache.entries()].sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, KEEP);
  return writeJson(STORE_KEY, Object.fromEntries(newest));
}

function remember(did: string, profile: PlayerProfile | null) {
  unscreened.delete(did);
  cache.set(did, { profile, fetchedAt: Date.now() });
  emit();
  saveStore();
}

/** Invisible characters a name could hide behind: controls, zero-widths, bidi overrides, line separators. */
function invisible(code: number): boolean {
  return code < 0x20 || (code >= 0x7f && code <= 0x9f) || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069) || code === 0xfeff;
}

/** Invisible characters out, whitespace collapsed, at most MAX_NAME_LENGTH characters. */
export function cleanName(raw: string): string {
  const visible = Array.from(raw)
    .map((c) => (/\s/.test(c) ? ' ' : invisible(c.codePointAt(0) ?? 0) ? '' : c))
    .join('');
  return Array.from(visible.replace(/\s+/g, ' ').trim()).slice(0, MAX_NAME_LENGTH).join('');
}

/** Why a name can't be saved, or null when it's fine (empty is fine: the generated nickname). */
export function nameProblem(raw: string): string | null {
  return isOffensive(cleanName(raw)) ? 'That name isn’t allowed. Pick another one.' : null;
}

/** The one rule for what STACKED shows of a profile: an offensive name or emoji avatar is left out. */
function screen(profile: PlayerProfile | null): PlayerProfile | null {
  if (!profile) return profile;
  const name = profile.name && !isOffensive(profile.name) ? profile.name : null;
  const emojiOk = !!profile.emoji && isAcceptableEmoji(profile.emoji);
  const avatar = profile.emoji && !emojiOk ? null : profile.avatar;
  return { ...profile, name, emoji: emojiOk ? profile.emoji : null, avatar };
}

/** What we show from a signed profile; anything malformed or offensive is left out. */
export function readProfile(doc: ProfileDoc, imageUrlFor: (id: string) => string | null = () => null): PlayerProfile {
  const name = typeof doc.displayName === 'string' ? cleanName(doc.displayName) : '';
  const avatar = typeof doc.avatar === 'string' ? doc.avatar : '';
  const emoji = avatar.startsWith('emoji:') ? Array.from(avatar.slice(6).trim()).slice(0, 8).join('') : '';
  const image = avatar.startsWith('image:') ? imageUrlFor(avatar.slice(6)) : null;
  const kept = emoji ? `emoji:${emoji}` : image ? avatar : null;
  return screen({ name: name || null, emoji: emoji || null, imageUrl: image, avatar: kept, version: doc.version })!;
}

/** The World's servers, and how to turn an `image:` avatar into a download URL on them. */
async function world() {
  const { client, servers } = await getBeacon();
  const imageUrlFor = (id: string) => mediaUrl(id, registryOf(servers), { allowKeyRefused: true });
  return { client, origins: servers.map((s) => s.origin), imageUrlFor };
}

/**
 * A player's profile: from the cache if it's fresh enough, otherwise fetched
 * from every server (the newest copy that verifies). Never throws. `own`: the
 * player's own profile, whose signed copy is also held for their next change.
 */
export async function getProfile(did: string, maxAgeMs = OTHERS_MAX_AGE, own = false): Promise<PlayerProfile | null> {
  await loadStore();
  const hit = cached(did);
  if (hit && Date.now() - hit.fetchedAt < maxAgeMs) return hit.profile;
  const running = inflight.get(did);
  if (running) return running;
  const p = world()
    .then(async ({ client, origins, imageUrlFor }) => {
      const doc = await client.fetchBestProfile(origins, did);
      if (own) await holdProfile(doc);
      const profile = doc ? readProfile(doc, imageUrlFor) : null;
      remember(did, profile);
      return profile;
    })
    // No server reachable: keep what we had, and try again next time.
    .catch(() => hit?.profile ?? null)
    .finally(() => inflight.delete(did));
  inflight.set(did, p);
  return p;
}

export const OWN_KEY = 'own-profile';
const holds = serialQueue();

/**
 * The newest signed copy of the player's own profile this device has seen, or
 * null. Passed to every change, so a server holding an older copy can't undo one.
 */
export async function heldProfile(did: string): Promise<ProfileDoc | null> {
  return bestVerifiedProfile(did, [await readJson<unknown>(OWN_KEY, null)], 0);
}

/** Keep `doc` as the player's own, unless the copy held for that account is as new. */
function holdProfile(doc: ProfileDoc | null): Promise<void> {
  return holds(async () => {
    if (!doc) return;
    const held = (await heldProfile(doc.id)) ?? undefined;
    if (acceptProfile(held, doc, 0).ok) await writeJson(OWN_KEY, doc);
  });
}

/** Fetch the player's own profile now and hold it, for a change that must start from the newest. Throws when no server answers. */
export async function fetchOwnProfile(did: string): Promise<ProfileDoc | null> {
  const { client, origins } = await world();
  await holdProfile(await client.fetchBestProfile(origins, did));
  return heldProfile(did);
}

export interface PublishResult {
  /** How many of the World's servers took the change, of `servers`. */
  saved: number;
  servers: number;
  /** `published`: every server took it, including those that keep the player's saves outside the World's list. */
  status: 'published' | 'partial' | 'failed';
  /** The newest profile there is after the change, or null when no server has one. */
  profile: PlayerProfile | null;
}

type ProfileChange = Pick<ProfileUpdate, 'displayName' | 'avatar' | 'appData' | 'revokeDevices' | 'addDevices'>;

/**
 * Change the player's profile on every server we know, with the SDK's
 * updateProfile: it starts from the newest copy anywhere, so devices,
 * revocations, handles, services, app data servers and fields other Beacon
 * games added all carry forward.
 */
async function updateOwnProfile(wallet: Wallet, change: ProfileChange): Promise<PublishResult> {
  const did = wallet.account.did;
  const [{ client, origins, imageUrlFor }, held] = await Promise.all([world(), heldProfile(did)]);
  // Upgrading from a build that held no signed copy: at least pass the version it last saw.
  if (!held) await loadStore();
  const r = await client.updateProfile({
    wallet,
    origins,
    profile: held,
    above: held ? undefined : cachedProfile(did)?.version,
    // A phone's device key doesn't expire and belongs in the profile; a browser session never does.
    addDevices: !change.revokeDevices && !wallet.auth.expires ? [{ did: wallet.device.did, auth: wallet.auth }] : undefined,
    ...change,
  });
  await holdProfile(r.profile);
  const saved = r.servers.filter((s) => s.ok && origins.includes(s.origin)).length;
  const profile = r.profile && readProfile(r.profile, imageUrlFor);
  if (saved && profile) remember(did, profile);
  return { saved, servers: origins.length, status: r.status, profile };
}

/** Sign and publish the player's name and avatar. */
export async function publishProfile(
  wallet: Wallet,
  change: { name: string; avatar: string | null },
  /** This device is going away (the identity is deleted here): list it as revoked, and STACKED's backup servers with it. */
  retireDevice = false,
): Promise<PublishResult> {
  const refused = nameProblem(change.name);
  if (refused) throw new Error(refused);
  return updateOwnProfile(wallet, {
    // null clears a name or avatar.
    displayName: cleanName(change.name) || null,
    avatar: change.avatar,
    ...(retireDevice && { revokeDevices: [wallet.device.did], appData: { game: WORLD_CONFIG.game, servers: null } }),
  });
}

/**
 * Name the servers that keep the player's STACKED backup in their profile (`[]`:
 * backup is off), so their other devices find it. Only the account root can read the list.
 */
export function publishBackupServers(wallet: Wallet, servers: readonly string[]): Promise<PublishResult> {
  return updateOwnProfile(wallet, { appData: { game: WORLD_CONFIG.game, servers } });
}
