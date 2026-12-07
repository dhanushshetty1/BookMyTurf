import type { ComponentType } from 'react';
import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';

// Crash reporting with Sentry: errors only, no personal data (no names, emails, IP addresses,
// screen recordings or performance tracing). Off until EXPO_PUBLIC_SENTRY_DSN is set, and off in
// development.

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN || '';

export const monitoringEnabled = Boolean(dsn) && !__DEV__;

if (monitoringEnabled) {
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    // Which build or over-the-air update crashed: "production", "preview".
    environment: Updates.channel || 'production',
    tracesSampleRate: 0,
  });
  if (Updates.updateId) Sentry.setTag('update_id', Updates.updateId);
}

/** Wraps the root layout so crashes in any screen are reported (a no-op while monitoring is off). */
export const withMonitoring = (Root: ComponentType<Record<string, unknown>>): ComponentType<Record<string, unknown>> =>
  (monitoringEnabled ? Sentry.wrap(Root) : Root);
