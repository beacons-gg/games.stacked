/**
 * EAS build hook (package.json "eas-build-pre-install"): stop a store/TestFlight
 * build that would ship pointing at no server, localhost, or the placeholder.
 * Development builds are allowed to use the local Docker server.
 */
const { shippingServersProblem } = require('./shipping-servers');

const profile = process.env.EAS_BUILD_PROFILE ?? '';
const servers = process.env.EXPO_PUBLIC_BEACON_SERVERS ?? '';
const shipping = ['testflight', 'production', 'production-apk'].includes(profile);

if (shipping) {
  const problem = shippingServersProblem(servers);
  if (problem) {
    console.error(
      `\n✘ EXPO_PUBLIC_BEACON_SERVERS is "${servers}" for the "${profile}" build: ${problem}.\n` +
        '  Set it with `eas env:set` in the EAS environment this profile uses (eas.json\n' +
        '  build env is not applied to `eas update`, so builds and updates would differ).\n' +
        '  iOS blocks plain http:// in release builds.\n',
    );
    process.exit(1);
  }
}
console.log(`Beacon servers for "${profile || 'local'}" build: ${servers || '(local default)'}`);
