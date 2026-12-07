// The assistant's wording. Keep the same text in client/src/features/chat/chatLabels.ts.
import type { ChatCard, ChatStatus } from './chatTypes';

export const CHAT_TEXT = {
  name: 'TurfArena Assistant',
  open: 'Ask the assistant',
  close: 'Close assistant',
  back: 'Back',
  home: 'Menu',
  askPlaceholder: 'Type what you need, e.g. football tomorrow evening',
  askFollowUp: 'Ask a follow-up…',
  send: 'Send',
  stop: 'Stop',
  retry: 'Try again',
  search: 'Search',
  thinking: 'Thinking…',
  answerTitle: 'Answer',
  stopped: 'Stopped',
  helpful: 'Helpful',
  notHelpful: 'Not helpful',
  tryThese: 'Try one of these:',
  loading: 'Loading…',
  menuFailed: 'Could not load this. Check your connection and try again.',
  offline: 'You seem to be offline. Check your connection and try again.',
  remaining: (n: number) => (n === 1 ? '1 typed question left today' : `${n} typed questions left today`),
  footer: 'Live TurfArena data. Bookings and payments happen on the screens the buttons open.',
};

/** Typed questions still go to the AI when the menu can't match them (false when it's off or used up). */
export const aiAvailable = (status: ChatStatus | null): boolean => Boolean(status?.enabled && status.remainingToday > 0);

/** The button text for a card. */
export const cardAction = (card: ChatCard): string => {
  switch (card.kind) {
    case 'VENUE': return 'Open venue';
    case 'SLOTS': return 'See this slot';
    case 'VENUES': return 'See venues';
    case 'MY_BOOKINGS': return card.params.bookingId ? 'Open booking' : 'My bookings';
    case 'LIVE_MATCH': return 'Watch';
    default: return 'Open';
  }
};
