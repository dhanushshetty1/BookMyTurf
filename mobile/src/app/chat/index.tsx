import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { LucideIcon } from 'lucide-react-native';
import {
  ArrowLeft, ArrowRight, BadgePercent, CalendarPlus, ChartColumn, ChevronRight, CircleHelp, History, House, LogIn, MapPin, Radio,
  RotateCcw, Search, Send, Settings, Sparkles, Square, Sun, ThumbsDown, ThumbsUp, Ticket, TriangleAlert, Undo2, X,
} from 'lucide-react-native';
import { Button, Chip, EmptyState, IconButton } from '../../components/ui';
import { colors, createStyles, fonts, radius, space, type } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { useAppSelector } from '../../store';
import { ChatText } from '../../features/chat/ChatText';
import { aiAvailable, CHAT_TEXT, cardAction } from '../../features/chat/chatLabels';
import { cardHref } from '../../features/chat/chatRoutes';
import { type ChatScreens, useChatScreens } from '../../features/chat/chatScreens';
import type { ChatCard, ChatMenuInput, ChatMenuOption, ChatMenuScreen } from '../../features/chat/chatTypes';
import { type Chat, useChat } from '../../features/chat/useChat';

/** The server names tile icons; unknown names get the assistant's own icon. Same set as the website. */
const ICONS: Record<string, LucideIcon> = {
  book: CalendarPlus, bookings: Ticket, refund: Undo2, offers: BadgePercent, venues: MapPin, live: Radio, help: CircleHelp,
  today: Sun, attention: TriangleAlert, search: Search, numbers: ChartColumn, activity: History, settings: Settings,
};

/** Buttons that open a real screen, filled in (a slot, a booking, a venue ...). */
function CardList({ cards, onCard }: { cards: ChatCard[]; onCard: (card: ChatCard) => void }) {
  return (
    <>
      {cards.map((card) => (
        <Pressable
          key={`${card.kind}-${JSON.stringify(card.params)}`}
          accessibilityRole="button"
          accessibilityLabel={`${cardAction(card)}: ${card.title}`}
          onPress={() => onCard(card)}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={type.h3} numberOfLines={1}>{card.title}</Text>
            {card.subtitle ? <Text style={type.small} numberOfLines={2}>{card.subtitle}</Text> : null}
          </View>
          <Text style={styles.cardAction}>{cardAction(card)}</Text>
          <ArrowRight size={16} color={colors.accent} />
        </Pressable>
      ))}
    </>
  );
}

/** A screen's own text box (a venue search, a match code). */
function InputBox({ input, disabled, onSubmit }: { input: ChatMenuInput; disabled: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  const send = () => { if (text.trim()) onSubmit(text.trim()); };
  return (
    <View style={styles.inlineInput}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={input.placeholder}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={input.placeholder}
        maxLength={input.maxLength}
        editable={!disabled}
        returnKeyType="search"
        onSubmitEditing={send}
        autoCapitalize={input.param === 'code' ? 'characters' : 'none'}
        style={[styles.input, { minHeight: 42 }]}
      />
      <IconButton icon={Search} label={CHAT_TEXT.search} onPress={send} disabled={disabled || !text.trim()} color={colors.onAccent} bg={colors.primary} />
    </View>
  );
}

/** A screen's choices: tiles (main menu), chips (filters such as the day) and rows (next steps). */
function Options({ options, disabled, onOpen }: { options: ChatMenuOption[]; disabled: boolean; onOpen: (o: ChatMenuOption) => void }) {
  const tiles = options.filter((o) => o.kind === 'tile');
  const chips = options.filter((o) => o.kind === 'chip');
  const rows = options.filter((o) => !o.kind);
  // Label too: the chosen day chip and the chosen time chip can open the same screen.
  const key = (o: ChatMenuOption) => `${o.label}-${o.step}-${JSON.stringify(o.params)}`;
  return (
    <>
      {tiles.length > 0 ? (
        <View style={styles.tiles}>
          {tiles.map((o, i) => {
            const Icon = ICONS[o.icon || ''] || Sparkles;
            const wide = i === tiles.length - 1 && tiles.length % 2 === 1;
            return (
              <Pressable key={key(o)} accessibilityRole="button" disabled={disabled} onPress={() => onOpen(o)}
                style={({ pressed }) => [styles.tile, wide && styles.tileWide, pressed && { opacity: 0.8 }]}>
                <View style={styles.tileIcon}><Icon size={20} color={colors.accent} /></View>
                <Text style={styles.tileText}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((o) => (
            <Chip key={key(o)} label={o.label} active={o.selected} onPress={disabled || o.selected ? undefined : () => onOpen(o)} />
          ))}
        </View>
      ) : null}
      {rows.length > 0 ? (
        <View style={styles.rows}>
          {rows.map((o, i) => (
            <Pressable key={key(o)} accessibilityRole="button" disabled={disabled} onPress={() => onOpen(o)}
              style={({ pressed }) => [styles.row, i > 0 && styles.rowDivider, pressed && { backgroundColor: colors.mint }]}>
              <Text style={styles.rowText}>{o.label}</Text>
              <ChevronRight size={16} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
}

function RetryLink({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={styles.retry} hitSlop={6}>
      <RotateCcw size={14} color={colors.accent} /><Text style={styles.retryText}>{CHAT_TEXT.retry}</Text>
    </Pressable>
  );
}

/** One menu screen. */
function MenuScreen({ screen, screens, onCard }: { screen: ChatMenuScreen; screens: ChatScreens; onCard: (card: ChatCard) => void }) {
  return (
    <View style={styles.screenBody}>
      <View style={[styles.lead, screen.failed && styles.leadFailed]}><ChatText text={screen.text} /></View>
      <CardList cards={screen.cards} onCard={onCard} />
      {screen.input ? (
        <InputBox key={JSON.stringify(screen.input.params)} input={screen.input} disabled={screens.loading}
          onSubmit={(text) => screens.open({ label: text, step: screen.input!.step, params: { ...screen.input!.params, [screen.input!.param]: text } })} />
      ) : null}
      {screen.failed ? <RetryLink onPress={screens.reload} disabled={screens.loading} /> : null}
      <Options options={screen.options} disabled={screens.loading} onOpen={screens.open} />
    </View>
  );
}

/** An AI answer: the question, the reply as it streams, its buttons; the menu again if it fails. */
function AiScreen({ chat, fallback, screens, onCard }: { chat: Chat; fallback: ChatMenuScreen | null; screens: ChatScreens; onCard: (card: ChatCard) => void }) {
  const last = chat.messages[chat.messages.length - 1];
  return (
    <View style={styles.screenBody}>
      {chat.messages.map((m, i) => (m.role === 'user' ? (
        <View key={i} style={styles.question}><Text style={styles.questionText} selectable>{m.text}</Text></View>
      ) : (
        <View key={i} style={{ gap: space.sm }}>
          <View style={[styles.lead, m.failed && styles.leadFailed]} accessibilityState={{ busy: Boolean(m.pending) }}>
            {m.pending && !m.text ? (
              <View style={styles.statusLine}><ActivityIndicator size="small" color={colors.accent} /><Text style={type.small}>{m.status || CHAT_TEXT.thinking}</Text></View>
            ) : (
              <>
                <ChatText text={m.text} />
                {m.pending && m.status ? (
                  <View style={[styles.statusLine, { marginTop: space.sm }]}><ActivityIndicator size="small" color={colors.accent} /><Text style={type.small}>{m.status}</Text></View>
                ) : null}
              </>
            )}
          </View>
          <CardList cards={m.cards} onCard={onCard} />
          <View style={styles.meta}>
            {m.stopped ? <Text style={styles.tag}>{CHAT_TEXT.stopped}</Text> : null}
            {m.failed && i === chat.messages.length - 1 ? <RetryLink onPress={() => void chat.retry()} disabled={chat.sending} /> : null}
            {m.id && !m.pending && !m.failed ? (
              <View style={styles.votes}>
                {(['UP', 'DOWN'] as const).map((value) => {
                  const on = m.feedback === value;
                  const Icon = value === 'UP' ? ThumbsUp : ThumbsDown;
                  return (
                    <Pressable key={value} accessibilityRole="button" accessibilityLabel={value === 'UP' ? CHAT_TEXT.helpful : CHAT_TEXT.notHelpful}
                      accessibilityState={{ selected: on }} hitSlop={6} onPress={() => void chat.giveFeedback(m.id!, value)}
                      style={[styles.vote, on && { backgroundColor: colors.mint }]}>
                      <Icon size={14} color={on ? colors.accent : colors.muted} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      )))}
      {last?.failed && fallback ? (
        <>
          <Text style={styles.sectionLabel}>{CHAT_TEXT.tryThese}</Text>
          <Options options={fallback.options} disabled={screens.loading} onOpen={screens.open} />
        </>
      ) : null}
    </View>
  );
}

/** The assistant, full screen, one screen at a time. Buttons open the right screen on top; Back returns here. */
export default function ChatScreen() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const router = useRouter();
  if (!user) {
    return (
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <IconButton icon={ArrowLeft} label="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} bg={colors.surfaceHigh} />
        </View>
        <EmptyState icon={Sparkles} title={CHAT_TEXT.name} message="Log in to use the assistant."
          action={<Button title="Log in" icon={LogIn} onPress={() => router.push('/login')} />} />
      </SafeAreaView>
    );
  }
  return <ChatBody key={`${user.id}:${user.role}`} userId={user.id} role={user.role} />;
}

function ChatBody({ userId, role }: { userId: string; role: string }) {
  const router = useRouter();
  const chat = useChat(userId);
  const screens = useChatScreens(userId, role, chat);
  const [draft, setDraft] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { current, start } = screens;
  const onAi = current?.kind === 'ai';
  const max = chat.status?.maxInputChars ?? 1000;
  const remaining = chat.status?.remainingToday ?? 0;
  const title = onAi ? CHAT_TEXT.answerTitle : current?.kind === 'menu' ? current.screen.title : CHAT_TEXT.name;

  useEffect(() => { start(); }, [start]);
  // A new screen starts at the top.
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [current?.id]);

  const openCard = (card: ChatCard) => {
    const href = cardHref(card);
    if (href) router.push(href);
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const submit = () => {
    const text = draft.trim().slice(0, max);
    if (!text || screens.loading || chat.sending) return;
    setDraft('');
    void screens.ask(text);
  };

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {screens.depth > 1 ? (
          <IconButton icon={ArrowLeft} label={CHAT_TEXT.back} onPress={screens.back} bg={colors.surfaceHigh} />
        ) : (
          <View style={styles.headerIcon}><Sparkles size={18} color={colors.accent} /></View>
        )}
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {screens.depth > 1 ? <IconButton icon={House} label={CHAT_TEXT.home} onPress={screens.home} bg={colors.surfaceHigh} /> : null}
        <IconButton icon={X} label={CHAT_TEXT.close} onPress={close} bg={colors.surfaceHigh} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          style={{ flex: 1, opacity: screens.loading ? 0.6 : 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => { if (onAi) scroll.current?.scrollToEnd({ animated: false }); }}
        >
          {screens.error ? (
            <View style={styles.screenBody}>
              <View style={[styles.lead, styles.leadFailed]}><Text style={type.body}>{screens.error.message}</Text></View>
              <RetryLink onPress={screens.error.retry} />
            </View>
          ) : !current ? (
            <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={type.small}>{CHAT_TEXT.loading}</Text></View>
          ) : current.kind === 'ai' ? (
            <AiScreen chat={chat} fallback={current.fallback} screens={screens} onCard={openCard} />
          ) : (
            <MenuScreen key={current.id} screen={current.screen} screens={screens} onCard={openCard} />
          )}
        </ScrollView>
        {screens.loading && current ? <ActivityIndicator style={styles.spinner} color={colors.accent} /> : null}

        <View style={styles.askBar}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={onAi ? CHAT_TEXT.askFollowUp : CHAT_TEXT.askPlaceholder}
            placeholderTextColor={colors.placeholder}
            accessibilityLabel={CHAT_TEXT.askPlaceholder}
            maxLength={max}
            returnKeyType="send"
            onSubmitEditing={submit}
            style={styles.input}
          />
          {chat.sending && onAi ? (
            <IconButton icon={Square} label={CHAT_TEXT.stop} onPress={chat.stop} bg={colors.surfaceHigh} />
          ) : (
            <IconButton icon={Send} label={CHAT_TEXT.send} onPress={submit} disabled={!draft.trim() || screens.loading || chat.sending} color={colors.onAccent} bg={colors.primary} />
          )}
        </View>
        <Text style={styles.footer}>{aiAvailable(chat.status) && remaining <= 3 ? CHAT_TEXT.remaining(remaining) : CHAT_TEXT.footer}</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  title: { flex: 1, fontFamily: fonts.display, fontSize: 20, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.ink },
  screenBody: { padding: space.lg, gap: space.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  spinner: { position: 'absolute', alignSelf: 'center', top: space.lg },
  lead: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 12 },
  leadFailed: { borderColor: colors.dangerLine, backgroundColor: colors.dangerBg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, minHeight: 92, gap: 10, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tileWide: { width: '100%', minHeight: 0, flexDirection: 'row', alignItems: 'center' },
  tileIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  tileText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  rows: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowText: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: colors.accent },
  cardAction: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accent },
  inlineInput: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  question: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.green, borderRadius: radius.lg, borderBottomRightRadius: 4, paddingHorizontal: space.md, paddingVertical: 10 },
  questionText: { ...type.body, color: colors.white },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tag: { ...type.small, fontSize: 11, backgroundColor: colors.neutralBg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  retryText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accent },
  votes: { flexDirection: 'row', gap: 4, marginLeft: 'auto' },
  vote: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { ...type.small, fontFamily: fonts.bodyBold },
  askBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.chrome },
  input: { flex: 1, minHeight: 44, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.fieldBg, color: colors.ink, fontFamily: fonts.body, fontSize: 15 },
  footer: { ...type.small, fontSize: 11, lineHeight: 15, paddingHorizontal: space.lg, paddingTop: 4, paddingBottom: space.sm, backgroundColor: colors.chrome },
}));
