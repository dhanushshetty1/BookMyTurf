// Sends push notifications through Expo's push service (https://docs.expo.dev/push-notifications/sending-notifications/).
// EXPO_ACCESS_TOKEN is optional: set it once "enhanced security for push" is on for the project.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100; // Expo's limit per request

/** Android shows a push only when its channel exists on the phone; the app creates this one. */
export const PUSH_CHANNEL_ID = 'booking-updates';

export const isExpoPushToken = (token) => typeof token === 'string' && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/.test(token);

/**
 * Send one message to many phones. Returns the tokens Expo says are no longer registered (to
 * forget). Throws when Expo could not take the request, so the outbox tries again later.
 */
export const sendPush = async (tokens, { title, body, data }, { fetchImpl = fetch } = {}) => {
  const unregistered = [];
  for (let i = 0; i < tokens.length; i += BATCH) {
    const batch = tokens.slice(i, i + BATCH);
    const messages = batch.map((to) => ({ to, title, body, data, sound: 'default', priority: 'high', channelId: PUSH_CHANNEL_ID }));
    const response = await fetchImpl(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.errors?.length) {
      throw new Error(result?.errors?.[0]?.message || `Expo push returned HTTP ${response.status}`);
    }
    (result.data || []).forEach((ticket, index) => {
      if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') unregistered.push(batch[index]);
    });
  }
  return unregistered;
};
