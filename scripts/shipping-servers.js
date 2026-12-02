/**
 * The one check that a shipping build or update points at real Beacon servers, shared by the EAS
 * build hook (scripts/check-build-env.js), the update publisher (scripts/publish-update.mjs) and
 * the web image (deploy/web/Dockerfile).
 * Returns what's wrong with EXPO_PUBLIC_BEACON_SERVERS, or null when it's fine: not empty, no
 * localhost, no placeholder, and HTTPS only (iOS blocks plain http:// in release builds).
 */
function shippingServersProblem(servers) {
  if (!servers || !servers.trim()) return 'no server is set';
  if (/localhost|127\.0\.0\.1/i.test(servers)) return 'it points at localhost';
  if (/YOUR-BEACON-SERVER/i.test(servers)) return 'it is still the placeholder';
  if (servers.split(',').some((s) => !s.trim().startsWith('https://'))) return 'every server must be https://';
  return null;
}

module.exports = { shippingServersProblem };
