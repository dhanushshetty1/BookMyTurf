// The assistant's data as the server sends it (server/src/modules/chat). Same shapes on the website.

export type ChatCardKind = 'VENUE' | 'SLOTS' | 'VENUES' | 'MY_BOOKINGS' | 'LIVE_MATCH' | 'OWNER_SECTION' | 'ADMIN_SECTION';

/** A button under a reply that opens a screen, filled in. Titles come from the server's database, never the model. */
export interface ChatCard {
  kind: ChatCardKind;
  title: string;
  subtitle: string | null;
  params: Record<string, string>;
}

export interface ChatMessage {
  id: string | null;
  role: 'user' | 'assistant';
  text: string;
  cards: ChatCard[];
  feedback?: 'UP' | 'DOWN' | null;
  /** Stopped by the person before it finished. */
  stopped?: boolean;
  /** The reply failed (busy, network); the person can try again. */
  failed?: boolean;
  /** Still being written. */
  pending?: boolean;
  /** Lookup in progress, e.g. "Checking free slots…". */
  status?: string | null;
}

export interface ChatStatus {
  /** The menu (always on). */
  menu?: boolean;
  /** Typed questions the menu can't match go to the AI. */
  enabled: boolean;
  reason?: 'OFF' | 'NOT_CONFIGURED' | 'RESTING';
  remainingToday: number;
  dailyLimit: number;
  maxInputChars: number;
}

export type ChatMenuParams = Record<string, string | number | boolean>;

/** One tap in the menu: the step to open and its details. */
export interface ChatMenuRequest {
  step: string;
  params: ChatMenuParams;
}

/** A choice on a screen: a row (next step), a chip (a filter such as a day) or a main-menu tile. */
export interface ChatMenuOption extends ChatMenuRequest {
  label: string;
  kind?: 'chip' | 'tile';
  /** Tiles: an icon name the apps map to their own icon. */
  icon?: string;
  /** Chips: the one this screen shows. */
  selected?: boolean;
}

/** A small text box on a screen (a search, a match code); its text is sent as `param`. */
export interface ChatMenuInput extends ChatMenuRequest {
  param: string;
  placeholder: string;
  maxLength: number;
}

/** What the server answers for one tap or typed text (wording comes from the server, the same in both apps). */
export interface ChatMenuScreen {
  step: string;
  title: string;
  text: string;
  cards: ChatCard[];
  options: ChatMenuOption[];
  input?: ChatMenuInput;
  failed?: boolean;
  /** Typed text that opened a step. */
  matched?: boolean;
  /** Typed text the menu could not match: the apps ask the AI (this screen is the fallback). */
  unmatched?: boolean;
}

/** What `done` carries at the end of a reply (the saved text wins over what streamed). */
export interface ChatDone {
  messageId: string | null;
  text: string;
  cards: ChatCard[];
  remainingToday: number;
  error?: string;
}

export type ChatStreamEvent =
  | { event: 'start'; data: { conversationId: string; title: string; isNew: boolean } }
  | { event: 'status'; data: { text: string } }
  | { event: 'text'; data: { delta: string } }
  | { event: 'card'; data: { card: ChatCard } }
  | { event: 'done'; data: ChatDone };
