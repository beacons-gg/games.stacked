import { mediaUrl, registryOf } from '@beaconsgg/client-sdk';
import { authorizationFromProfileEntry, buildProfile, type Wallet } from '@beaconsgg/identity';
import type { ProfileDoc } from '@beaconsgg/protocol-types';
import { readJson, writeJson } from '@/storage/kv';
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
const STORE_KEY = 'profiles';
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

async function fetchBest(did: string): Promise<{ doc: ProfileDoc | null; origins: string[]; imageUrlFor: (id: string) => string | null }> {
  const { client, servers } = await getBeacon();
  const origins = servers.map((s) => s.origin);
  const doc = await client.fetchBestProfile(origins, did);
  return { doc, origins, imageUrlFor: (id) => mediaUrl(id, registryOf(servers), { allowKeyRefused: true }) };
}

/**
 * A player's profile: from the cache if it's fresh enough, otherwise fetched
 * from every server (the newest copy that verifies). Never throws.
 */
export async function getProfile(did: string, maxAgeMs = OTHERS_MAX_AGE): Promise<PlayerProfile | null> {
  await loadStore();
  const hit = cached(did);
  if (hit && Date.now() - hit.fetchedAt < maxAgeMs) return hit.profile;
  const running = inflight.get(did);
  if (running) return running;
  const p = fetchBest(did)
    .then(({ doc, imageUrlFor }) => {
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

export interface PublishResult {
  saved: number;
  servers: number;
  profile: PlayerProfile;
}

/**
 * Sign and publish the player's name and avatar to every server we know.
 * Builds on the best published copy, so devices, revocations, handles,
 * services and fields other Beacon games added all carry forward.
 */
export async function publishProfile(
  wallet: Wallet,
  change: { name: string; avatar: string | null },
  /** This device is going away (the identity is deleted here): list it as revoked, not authorized. */
  retireDevice = false,
): Promise<PublishResult> {
  const refused = nameProblem(change.name);
  if (refused) throw new Error(refused);
  const did = wallet.account.did;
  const { client, servers } = await getBeacon();
  const origins = servers.map((s) => s.origin);
  const imageUrlFor = (id: string) => mediaUrl(id, registryOf(servers), { allowKeyRefused: true });

  const attempt = async (): Promise<{ saved: number; stale: boolean; doc: ProfileDoc }> => {
    const best = await client.fetchBestProfile(origins, did);
    const now = Date.now();
    const devices = (best?.devices ?? [])
      .filter((d) => !d.auth.expires || Date.parse(d.auth.expires) > now)
      .map((d) => ({ did: d.key, auth: authorizationFromProfileEntry(did, d) }));
    // A phone's device key doesn't expire and belongs in the profile; a browser session never does.
    if (!retireDevice && !wallet.auth.expires && !devices.some((d) => d.did === wallet.device.did)) devices.push({ did: wallet.device.did, auth: wallet.auth });
    const name = cleanName(change.name);
    const revoked = retireDevice ? [...new Set([...(best?.revoked ?? []), wallet.device.did])] : best?.revoked;
    const doc = buildProfile(wallet.account, {
      version: Math.max(best?.version ?? 0, cachedProfile(did)?.version ?? 0) + 1,
      devices: retireDevice ? devices.filter((d) => d.did !== wallet.device.did) : devices,
      revoked,
      handles: best?.handles,
      services: best?.services,
      // Left out, a name or avatar is cleared (buildProfile owns both fields).
      displayName: name || undefined,
      avatar: change.avatar ?? undefined,
      supersedes: best,
    });
    const results = await Promise.allSettled(origins.map((o) => client.publishProfile(o, doc)));
    const ok = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    const stale = results.some((r) => r.status === 'fulfilled' && r.value.error === 'stale');
    return { saved: ok, stale, doc };
  };

  let r = await attempt();
  // Another device published a newer version in between: build on that one instead.
  if (r.stale) r = await attempt();
  const profile = readProfile(r.doc, imageUrlFor);
  if (r.saved) remember(did, profile);
  return { saved: r.saved, servers: origins.length, profile };
}
