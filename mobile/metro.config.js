// Sentry's Metro config: Expo's default config plus debug IDs, so crash reports from release
// builds and over-the-air updates map back to the original source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
