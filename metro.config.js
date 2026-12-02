// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// obscenity's browser entry (exports "import": dist/index.mjs) does `import mod from './index.js'`
// on a CommonJS file marked __esModule, so in the web bundle `mod` is undefined and the app dies
// at startup ("n.default is undefined"). Use the CommonJS file everywhere, as iOS and Android
// already do (its "react-native" entry).
const obscenity = require.resolve('obscenity');
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === 'obscenity'
    ? { type: 'sourceFile', filePath: obscenity }
    : (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);

module.exports = config;
