/**
 * The fingerprint is the runtime version: an update reaches only builds that share it.
 *
 * The App Store wants a higher `version` for every release, even one with no native change, and the
 * version is hashed by default, so each store release would cut the one before it off from updates.
 * Hash a fixed version instead. It stays 1.1.0 for good: that keeps the 1.1.0 store builds' runtime,
 * and a real native change still moves the fingerprint. (`sourceSkips: ['ExpoConfigVersions']` would
 * do the same, but leaving the version out would move the fingerprint once.)
 */
const HASHED_VERSION = '1.1.0';

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  fileHookTransform(source, chunk) {
    if (source.type !== 'contents' || source.id !== 'expoConfig' || chunk == null) return chunk;
    // Assigning to an existing key keeps the key order, so the hashed text is otherwise unchanged.
    return JSON.stringify({ ...JSON.parse(chunk.toString()), version: HASHED_VERSION });
  },
};
