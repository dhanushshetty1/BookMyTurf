import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

// Over-the-air updates (EAS Update). The app checks on launch by itself (app.json
// updates.checkAutomatically) and starts the newest downloaded version on the next launch. This
// also checks when the app comes back to the front after a while, and downloads quietly: the
// update starts next time the app opens, never in the middle of a booking.
// Off in development and in Expo Go, and until updates.url is set (`eas update:configure`).

const CHECK_EVERY_MS = 30 * 60_000;
let lastCheck = Date.now();
let checking = false;

async function fetchUpdateQuietly() {
  if (checking || !Updates.isEnabled || __DEV__) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const { isAvailable } = await Updates.checkForUpdateAsync();
    if (isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Offline or the update server is busy: try again next time.
  } finally {
    checking = false;
  }
}

/** Mounted once in the root layout. */
export function useQuietUpdates() {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastCheck > CHECK_EVERY_MS) void fetchUpdateQuietly();
    });
    return () => sub.remove();
  }, []);
}
