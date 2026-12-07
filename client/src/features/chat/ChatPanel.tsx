import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BadgePercent, CalendarPlus, ChartColumn, ChevronRight, CircleHelp, History, House, Loader2, MapPin, Radio,
  RotateCcw, Search, Send, Settings, Sparkles, Square, Sun, ThumbsDown, ThumbsUp, Ticket, TriangleAlert, Undo2, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { ChatText } from './ChatText';
import { aiAvailable, CHAT_TEXT, cardAction } from './chatLabels';
import { cardTarget } from './chatRoutes';
import type { ChatScreens } from './chatScreens';
import type { ChatCard, ChatMenuInput, ChatMenuOption, ChatMenuScreen } from './chatTypes';
import type { Chat } from './useChat';
import styles from './Chat.module.css';

const NARROW = '(max-width: 640px)';

/** The server names tile icons; unknown names get the assistant's own icon. */
const ICONS: Record<string, LucideIcon> = {
  book: CalendarPlus, bookings: Ticket, refund: Undo2, offers: BadgePercent, venues: MapPin, live: Radio, help: CircleHelp,
  today: Sun, attention: TriangleAlert, search: Search, numbers: ChartColumn, activity: History, settings: Settings,
};

/** Buttons that open a real screen, filled in (a slot, a booking, a venue ...). */
const CardList: React.FC<{ cards: ChatCard[]; onCard: (card: ChatCard) => void }> = ({ cards, onCard }) => (cards.length ? (
  <div className={styles.cards}>
    {cards.map((card) => (
      <button key={`${card.kind}-${JSON.stringify(card.params)}`} type="button" className={styles.card} onClick={() => onCard(card)}>
        <span className={styles.cardText}>
          <strong>{card.title}</strong>
          {card.subtitle && <small>{card.subtitle}</small>}
        </span>
        <span className={styles.cardAction}>{cardAction(card)} <ArrowRight size={14} /></span>
      </button>
    ))}
  </div>
) : null);

/** A screen's own text box (a venue search, a match code). */
const InputBox: React.FC<{ input: ChatMenuInput; disabled: boolean; onSubmit: (text: string) => void }> = ({ input, disabled, onSubmit }) => {
  const [text, setText] = useState('');
  return (
    <form className={styles.inlineInput} onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSubmit(text.trim()); }}>
      <Search size={15} aria-hidden="true" />
      <input value={text} maxLength={input.maxLength} placeholder={input.placeholder} aria-label={input.placeholder}
        disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className={styles.inlineGo} disabled={disabled || !text.trim()}>{CHAT_TEXT.search}</button>
    </form>
  );
};

/** A screen's choices: tiles (main menu), chips (filters such as the day) and rows (next steps). */
const Options: React.FC<{ options: ChatMenuOption[]; disabled: boolean; onOpen: (o: ChatMenuOption) => void }> = ({ options, disabled, onOpen }) => {
  const tiles = options.filter((o) => o.kind === 'tile');
  const chips = options.filter((o) => o.kind === 'chip');
  const rows = options.filter((o) => !o.kind);
  // Label too: the chosen day chip and the chosen time chip can open the same screen.
  const key = (o: ChatMenuOption) => `${o.label}-${o.step}-${JSON.stringify(o.params)}`;
  return (
    <>
      {tiles.length > 0 && (
        <div className={styles.tiles}>
          {tiles.map((o) => {
            const Icon = ICONS[o.icon || ''] || Sparkles;
            return (
              <button key={key(o)} type="button" className={styles.tile} disabled={disabled} onClick={() => onOpen(o)}>
                <span className={styles.tileIcon} aria-hidden="true"><Icon size={20} /></span>
                <span>{o.label}</span>
              </button>
            );
          })}
        </div>
      )}
      {chips.length > 0 && (
        <div className={styles.chips}>
          {chips.map((o) => (
            <button key={key(o)} type="button" className={o.selected ? styles.chipOn : styles.chip} aria-pressed={Boolean(o.selected)}
              disabled={disabled || o.selected} onClick={() => onOpen(o)}>
              {o.label}
            </button>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className={styles.rows}>
          {rows.map((o) => (
            <button key={key(o)} type="button" className={styles.row} disabled={disabled} onClick={() => onOpen(o)}>
              <span>{o.label}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </>
  );
};

/** One menu screen. */
const MenuScreen: React.FC<{ screen: ChatMenuScreen; screens: ChatScreens; onCard: (card: ChatCard) => void }> = ({ screen, screens, onCard }) => (
  <div className={styles.screen}>
    <div className={`${styles.lead} ${screen.failed ? styles.leadFailed : ''}`}>
      <ChatText text={screen.text} className={styles.text} />
    </div>
    <CardList cards={screen.cards} onCard={onCard} />
    {screen.input && (
      <InputBox key={JSON.stringify(screen.input.params)} input={screen.input} disabled={screens.loading}
        onSubmit={(text) => screens.open({ label: text, step: screen.input!.step, params: { ...screen.input!.params, [screen.input!.param]: text } })} />
    )}
    {screen.failed && (
      <button type="button" className={styles.retryBtn} disabled={screens.loading} onClick={screens.reload}>
        <RotateCcw size={14} /> {CHAT_TEXT.retry}
      </button>
    )}
    <Options options={screen.options} disabled={screens.loading} onOpen={screens.open} />
  </div>
);

/** An AI answer: the question, the reply as it streams, its buttons; the menu again if it fails. */
const AiScreen: React.FC<{ chat: Chat; fallback: ChatMenuScreen | null; screens: ChatScreens; onCard: (card: ChatCard) => void }> = ({ chat, fallback, screens, onCard }) => {
  const last = chat.messages[chat.messages.length - 1];
  return (
    <div className={styles.screen}>
      {chat.messages.map((m, i) => (m.role === 'user' ? (
        <p key={i} className={styles.question}>{m.text}</p>
      ) : (
        <div key={i} className={styles.answer}>
          <div className={`${styles.lead} ${m.failed ? styles.leadFailed : ''}`} aria-busy={m.pending || undefined}>
            {m.pending && !m.text ? (
              <span className={styles.statusLine}><Loader2 size={14} className={styles.spin} /> {m.status || CHAT_TEXT.thinking}</span>
            ) : (
              <>
                <ChatText text={m.text} className={styles.text} />
                {m.pending && m.status && <span className={styles.statusLine}><Loader2 size={14} className={styles.spin} /> {m.status}</span>}
              </>
            )}
          </div>
          <CardList cards={m.cards} onCard={onCard} />
          <div className={styles.meta}>
            {m.stopped && <span className={styles.tag}>{CHAT_TEXT.stopped}</span>}
            {m.failed && i === chat.messages.length - 1 && (
              <button type="button" className={styles.linkBtn} onClick={() => void chat.retry()} disabled={chat.sending}>
                <RotateCcw size={13} /> {CHAT_TEXT.retry}
              </button>
            )}
            {m.id && !m.pending && !m.failed && (
              <span className={styles.feedback}>
                <button type="button" aria-label={CHAT_TEXT.helpful} aria-pressed={m.feedback === 'UP'} title={CHAT_TEXT.helpful}
                  className={m.feedback === 'UP' ? styles.voteOn : styles.vote} onClick={() => void chat.giveFeedback(m.id!, 'UP')}>
                  <ThumbsUp size={13} />
                </button>
                <button type="button" aria-label={CHAT_TEXT.notHelpful} aria-pressed={m.feedback === 'DOWN'} title={CHAT_TEXT.notHelpful}
                  className={m.feedback === 'DOWN' ? styles.voteOn : styles.vote} onClick={() => void chat.giveFeedback(m.id!, 'DOWN')}>
                  <ThumbsDown size={13} />
                </button>
              </span>
            )}
          </div>
        </div>
      )))}
      {last?.failed && fallback && (
        <>
          <p className={styles.sectionLabel}>{CHAT_TEXT.tryThese}</p>
          <Options options={fallback.options} disabled={screens.loading} onOpen={screens.open} />
        </>
      )}
    </div>
  );
};

/** The assistant: a side panel on wide screens, full screen on phones. One screen at a time. */
const ChatPanel: React.FC<{ chat: Chat; screens: ChatScreens; onClose: () => void }> = ({ chat, screens, onClose }) => {
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const { current, start } = screens;
  const onAi = current?.kind === 'ai';
  const max = chat.status?.maxInputChars ?? 1000;
  const remaining = chat.status?.remainingToday ?? 0;
  const title = onAi ? CHAT_TEXT.answerTitle : current?.kind === 'menu' ? current.screen.title : CHAT_TEXT.name;

  useEscapeKey(onClose);
  useEffect(() => { start(); }, [start]);
  // A new screen starts at the top; an answer follows its text as it streams.
  useLayoutEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [current?.id]);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (onAi && body) body.scrollTop = body.scrollHeight;
  }, [onAi, chat.messages]);

  const openCard = (card: ChatCard) => {
    const target = cardTarget(card);
    if (!target) return;
    navigate(target.to, target.state ? { state: target.state } : undefined);
    // On a phone the panel covers the page: get out of the way.
    if (window.matchMedia(NARROW).matches) onClose();
  };

  const submit = () => {
    const text = draft.trim().slice(0, max);
    if (!text || screens.loading || chat.sending) return;
    setDraft('');
    void screens.ask(text);
  };

  return (
    <section className={styles.panel} role="dialog" aria-modal="false" aria-label={CHAT_TEXT.name}>
      <header className={styles.header}>
        {screens.depth > 1 ? (
          <button type="button" className={styles.iconBtn} aria-label={CHAT_TEXT.back} title={CHAT_TEXT.back} onClick={screens.back}>
            <ArrowLeft size={18} />
          </button>
        ) : (
          <span className={styles.headerIcon} aria-hidden="true"><Sparkles size={17} /></span>
        )}
        <strong className={styles.title}>{title}</strong>
        {screens.depth > 1 && (
          <button type="button" className={styles.iconBtn} aria-label={CHAT_TEXT.home} title={CHAT_TEXT.home} onClick={screens.home}>
            <House size={18} />
          </button>
        )}
        <button type="button" className={styles.iconBtn} aria-label={CHAT_TEXT.close} title={CHAT_TEXT.close} onClick={onClose}>
          <X size={18} />
        </button>
      </header>

      <div ref={bodyRef} className={`${styles.body} ${screens.loading ? styles.bodyLoading : ''}`} aria-live="polite" aria-busy={screens.loading || undefined}>
        {screens.error ? (
          <div className={styles.screen}>
            <div className={`${styles.lead} ${styles.leadFailed}`}>{screens.error.message}</div>
            <button type="button" className={styles.retryBtn} onClick={screens.error.retry}><RotateCcw size={14} /> {CHAT_TEXT.retry}</button>
          </div>
        ) : !current ? (
          <p className={styles.muted}><Loader2 size={14} className={styles.spin} /> {CHAT_TEXT.loading}</p>
        ) : current.kind === 'ai' ? (
          <AiScreen chat={chat} fallback={current.fallback} screens={screens} onCard={openCard} />
        ) : (
          <MenuScreen key={current.id} screen={current.screen} screens={screens} onCard={openCard} />
        )}
        {screens.loading && current && <span className={styles.loadingBar} aria-hidden="true" />}
      </div>

      <form className={styles.askBar} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input
          value={draft}
          maxLength={max}
          placeholder={onAi ? CHAT_TEXT.askFollowUp : CHAT_TEXT.askPlaceholder}
          aria-label={CHAT_TEXT.askPlaceholder}
          onChange={(e) => setDraft(e.target.value)}
        />
        {chat.sending && onAi ? (
          <button type="button" className={styles.stopBtn} onClick={chat.stop} aria-label={CHAT_TEXT.stop} title={CHAT_TEXT.stop}>
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" className={styles.sendBtn} disabled={!draft.trim() || screens.loading || chat.sending} aria-label={CHAT_TEXT.send} title={CHAT_TEXT.send}>
            <Send size={16} />
          </button>
        )}
      </form>
      <p className={styles.footer}>
        {aiAvailable(chat.status) && remaining <= 3 ? CHAT_TEXT.remaining(remaining) : CHAT_TEXT.footer}
      </p>
    </section>
  );
};

export default ChatPanel;
