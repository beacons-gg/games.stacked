// Entry point. The randomness polyfill must load before anything imports
// @beaconsgg/identity or ulid (ulid captures its random source at import time).
// On web it does nothing: browsers already provide crypto.getRandomValues.
import 'react-native-get-random-values';
import 'expo-router/entry';
