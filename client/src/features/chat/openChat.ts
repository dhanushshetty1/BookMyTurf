/** Opens the assistant panel from anywhere on the site (e.g. a "Get help" button). */
export const OPEN_CHAT_EVENT = 'turfarena:open-chat';

export const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
