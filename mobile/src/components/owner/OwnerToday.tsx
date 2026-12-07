import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { CalendarClock, CheckCircle2, ChevronRight, LayoutGrid, QrCode, ScanLine, XCircle, Zap } from 'lucide-react-native';
import { Alert, Badge, Button, Card, EmptyState, Input, Loader, SectionHeader, SummaryStrip } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { apiErrorMessage } from '../../services/api';
import { bookingService, type OwnerOverview, type OwnerTodayGame } from '../../services';
import { formatDayLabel, formatTime, rupees } from '../../utils/format';
import { useNow } from '../../utils/useNow';
import { findByCode, gameProgress, gameState, splitGames, timeToGo } from '../../utils/liveGames';
import { haptics } from '../../lib/haptics';
import { PassScanner } from './PassScanner';
import { NotifyNudge } from './NotifyNudge';
import { GateScanMoment } from './GateScanMoment';
import { gateRefusalFrom, gateState, type GateScan } from '../../utils/gateScan';

type Props = {
  onOfflineBooking: () => void;
  onOpenBookings: () => void;
  /** Opens Bookings searched for an entry code (from a gate scan). */
  onFindBooking: (code: string) => void;
  /** Opens the assistant (a pass that won't check in). */
  onHelp: () => void;
  /** Opens the day board (every court, hour by hour). */
  onOpenBoard: () => void;
};

const courtsLabel = (game: OwnerTodayGame) => `${game.courts.join(', ') || 'Court'}${game.bookingType === 'HALF' ? ' · Half court' : ''}`;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** How often today's games are fetched again (the website uses the same). */
const POLL_MS = 2 * 60_000;

/** The owner's first screen: who is on court now, what's next, and today's takings. Same as the website. */
export function OwnerToday({ onOfflineBooking, onOpenBookings, onFindBooking, onHelp, onOpenBoard }: Props) {
  useTheme();
  const [data, setData] = useState<OwnerOverview | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow(30_000);

  const load = useCallback(async () => {
    try { setData(await bookingService.getOwnerOverview()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, "Could not load today's overview. Check your connection and try again.")); }
    finally { setIsLoading(false); setRefreshing(false); }
  }, []);

  // Fetch on mount, then every couple of minutes to pick up new bookings.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its await resolves
    void load();
    const poll = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(poll);
  }, [load]);

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.accent} />;

  if (isLoading) return <Loader message="Loading today..." />;
  if (!data) {
    return (
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={refresh}>
        <Card>
          <Alert message={error} style={{ marginBottom: space.md }} />
          <Button title="Try again" variant="secondary" onPress={() => { setIsLoading(true); void load(); }} />
        </Card>
      </ScrollView>
    );
  }

  const { today, week, schedule } = data;
  const groups = splitGames(schedule, now);
  const upcoming = [...groups.soon, ...groups.later];

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} refreshControl={refresh}>
      <Text style={type.eyebrow}>{formatDayLabel(`${data.date}T12:00:00+05:30`)}</Text>
      <Text style={type.h1}>Today</Text>
      <Alert message={error} style={{ marginTop: space.sm }} />
      <NotifyNudge />

      <LiveNow live={groups.live} soon={groups.soon} next={groups.later[0]} now={now} />

      {/* Earnings */}
      <View style={[styles.hero, styles.block]} accessible accessibilityLabel={`Earned today ${rupees(today.revenue)}`}>
        <Text style={styles.heroLabel}>Earned today</Text>
        <Text style={styles.heroValue}>{rupees(today.revenue)}</Text>
        <Text style={styles.heroHint}>from {plural(today.games, 'game')}</Text>
      </View>

      <SummaryStrip
        style={styles.blockSm}
        items={[
          { label: 'Still to come', value: upcoming.length, live: groups.live.length > 0 },
          { label: 'Last 7 days', value: rupees(week.revenue), accent: true },
          { label: 'Games (7 days)', value: week.games },
        ]}
      />

      <View style={[styles.blockSm, { flexDirection: 'row', gap: space.sm }]}>
        <Button title="Walk-in booking" icon={Zap} onPress={onOfflineBooking} style={{ flex: 1 }} />
        <Button title="Day board" icon={LayoutGrid} variant="secondary" onPress={onOpenBoard} style={{ flex: 1 }} />
      </View>

      <CodeCheck games={schedule} now={now} onCheckedIn={() => void load()} onFindBooking={onFindBooking} onHelp={onHelp} />

      {/* Schedule */}
      <SectionHeader
        title="Today's schedule"
        style={styles.sectionTop}
        right={<LinkButton label="All bookings" onPress={onOpenBookings} />}
      />
      {schedule.length === 0 ? (
        <Card>
          <EmptyState icon={CalendarClock} title="No games booked today" message="Players who turn up at the venue can be added with Walk-in booking." />
        </Card>
      ) : (
        <>
          {groups.live.length ? <GameGroup title="On court" games={groups.live} variant="live" /> : null}
          {upcoming.length ? <GameGroup title="Up next" games={upcoming} variant="next" /> : null}
          {groups.done.length ? <GameGroup title="Finished" games={groups.done} variant="done" /> : null}
        </>
      )}

    </ScrollView>
  );
}

/**
 * The gate: scan the QR on a player's pass, or type its code. A code from today's games shows
 * who it is as you type; Check in marks them arrived (their open pass turns into "You're in").
 * Every answer opens a full-screen result (GateScanMoment); "Scan next" goes straight back to the camera.
 */
function CodeCheck({ games, now, onCheckedIn, onFindBooking, onHelp }: {
  games: OwnerTodayGame[]; now: number; onCheckedIn: () => void; onFindBooking: (code: string) => void; onHelp: () => void;
}) {
  useTheme();
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [scan, setScan] = useState<GateScan | null>(null);
  const [scanBusy, setScanBusy] = useState<'undo' | 'early' | null>(null);
  const match = findByCode(games, code);
  const state = match ? gameState(match, now) : null;
  const tone = !match ? colors.danger : state === 'done' ? colors.warning : colors.accent;

  const show = (next: GateScan) => {
    setScan(next);
    if (gateState(next) === 'in') haptics.success(); else haptics.warning();
  };

  const checkIn = async (value: string, early = false) => {
    setBusy(true);
    setResult(null);
    try {
      show({ pass: await bookingService.checkIn(value, early) });
      setCode('');
      onCheckedIn();
    } catch (err: any) {
      const refusal = gateRefusalFrom(err?.response?.data, value.trim().toUpperCase());
      if (refusal) {
        show({ refusal });
        setCode('');
      } else {
        haptics.warning();
        setScan(null);
        setResult({ ok: false, text: apiErrorMessage(err, 'Could not check in this pass. Try again.') });
      }
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    const passCode = scan?.pass?.code;
    if (!passCode) return;
    setScanBusy('undo');
    try {
      await bookingService.undoCheckIn(passCode);
      setResult({ ok: true, text: `Check-in undone for ${scan?.pass?.name || 'this pass'}. Scan again when they arrive.` });
      setScan(null);
      onCheckedIn();
    } catch (err) {
      setScan(null);
      setResult({ ok: false, text: apiErrorMessage(err, 'Could not undo the check-in. Try again.') });
    } finally {
      setScanBusy(null);
    }
  };

  const allowEarly = async () => {
    const passCode = scan?.refusal?.details.code;
    if (!passCode) return;
    setScanBusy('early');
    await checkIn(passCode, true);
    setScanBusy(null);
  };

  return (
    <Card style={styles.blockSm}>
      <Text style={type.label}>Gate check-in</Text>
      <Button title="Scan entry pass" icon={QrCode} onPress={() => { setResult(null); setScanning(true); }} style={{ marginTop: space.sm }} />
      <Input
        label="Or type the entry code"
        icon={ScanLine}
        value={code}
        onChangeText={(text) => { setCode(text); setResult(null); }}
        placeholder="e.g. 145204"
        keyboardType="number-pad"
        autoCorrect={false}
        containerStyle={{ marginBottom: 0, marginTop: space.md }}
      />
      <View accessibilityLiveRegion="polite" style={styles.codeResult}>
        {result ? (
          <View style={styles.codeRow}>
            {result.ok ? <CheckCircle2 size={16} color={colors.accent} /> : <XCircle size={16} color={colors.danger} />}
            <Text style={[type.small, { flex: 1, color: result.ok ? colors.accent : colors.danger }]}>{result.text}</Text>
          </View>
        ) : !code.trim() ? (
          <Text style={type.small}>Players show a QR and a code on their pass.</Text>
        ) : (
          <View style={styles.codeRow}>
            {match && state !== 'done' ? <CheckCircle2 size={16} color={tone} /> : <XCircle size={16} color={tone} />}
            <Text style={[type.small, { flex: 1, color: tone }]}>
              {match
                ? `${match.customerName} · ${courtsLabel(match)} · ${formatTime(match.startTimeUTC)}–${formatTime(match.endTimeUTC)} · ${match.checkedInAt ? `checked in ${formatTime(match.checkedInAt)}` : state === 'live' ? 'on now' : state === 'done' ? 'already finished' : `starts ${timeToGo(match, now)}`}`
                : 'No booking today with this code'}
            </Text>
          </View>
        )}
      </View>
      {code.trim() ? (
        <Button title="Check in" icon={CheckCircle2} variant="secondary" loading={busy} onPress={() => void checkIn(code)} style={{ marginTop: space.sm }} />
      ) : null}
      <PassScanner visible={scanning} onClose={() => setScanning(false)} onScanned={(value) => { setScanning(false); void checkIn(value); }} />
      {scan ? (
        <GateScanMoment
          scan={scan}
          now={now}
          busy={scanBusy}
          onClose={() => setScan(null)}
          // iOS can't open the camera sheet while the result is still closing, so wait for it.
          onScanNext={() => { setScan(null); setResult(null); setTimeout(() => setScanning(true), 350); }}
          onUndo={() => void undo()}
          onAllowEarly={() => void allowEarly()}
          onFind={(passCode) => { setScan(null); onFindBooking(passCode); }}
          onHelp={() => { setScan(null); onHelp(); }}
        />
      ) : null}
    </Card>
  );
}

/** Games on court right now and those starting within the hour; one quiet line when there are none. */
function LiveNow({ live, soon, next, now }: { live: OwnerTodayGame[]; soon: OwnerTodayGame[]; next?: OwnerTodayGame; now: number }) {
  useTheme();
  if (!live.length && !soon.length) {
    return (
      <View style={[styles.idle, styles.block]} accessibilityRole="summary">
        <View style={styles.idleDot} />
        <Text style={[type.small, { flex: 1 }]}>
          <Text style={{ color: colors.ink, fontFamily: fonts.bodySemi }}>No games on court right now. </Text>
          {next ? `Next: ${formatTime(next.startTimeUTC)} · ${courtsLabel(next)} · ${next.customerName} (${timeToGo(next, now)})` : 'No more games booked today.'}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.live, styles.block]}>
      {live.length ? (
        <>
          <View style={styles.liveHead}>
            <View style={styles.liveDot} />
            <Text style={styles.liveTitle}>Live now</Text>
            <Text style={styles.liveMuted}>{plural(live.length, 'game')} on court</Text>
          </View>
          {live.map((game) => {
            const progress = gameProgress(game, now);
            return (
              <View key={game.id} style={styles.liveCard} accessible accessibilityLabel={`${courtsLabel(game)}: ${game.customerName}, ${timeToGo(game, now)}`}>
                <View style={styles.rowBetween}>
                  <Text style={styles.liveCourt} numberOfLines={1}>{courtsLabel(game)}</Text>
                  <Text style={styles.liveLeft}>{timeToGo(game, now)}</Text>
                </View>
                <Text style={styles.liveName} numberOfLines={1}>{game.customerName}</Text>
                <Text style={styles.liveMuted}>
                  {formatTime(game.startTimeUTC)} – {formatTime(game.endTimeUTC)}{game.bookingCode ? ` · Code ${game.bookingCode}` : ''}{game.isOffline ? ' · Walk-in' : ''}
                </Text>
                <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress * 100}%` }]} /></View>
              </View>
            );
          })}
        </>
      ) : null}
      {soon.length ? (
        <View style={live.length ? styles.soonDivider : null}>
          <Text style={[styles.liveMuted, styles.soonTitle]}>{live.length ? 'Starting soon' : 'No games on court right now · starting soon'}</Text>
          {soon.map((game) => (
            <View key={game.id} style={styles.soonRow}>
              <Text style={styles.soonTime}>{formatTime(game.startTimeUTC)}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.soonName} numberOfLines={1}>{game.customerName}</Text>
                <Text style={styles.liveMuted} numberOfLines={1}>{courtsLabel(game)}{game.bookingCode ? ` · Code ${game.bookingCode}` : ''}</Text>
              </View>
              <Text style={styles.liveLeft}>{timeToGo(game, now)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function GameGroup({ title, games, variant }: { title: string; games: OwnerTodayGame[]; variant: 'live' | 'next' | 'done' }) {
  useTheme();
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={[type.label, { marginBottom: space.sm }]}>{title}</Text>
      {games.map((game) => (
        <View key={game.id} style={[styles.game, variant === 'live' && styles.gameLive, variant === 'done' && { opacity: 0.6 }]}>
          <View style={styles.gameTime}>
            <Text style={type.h3}>{formatTime(game.startTimeUTC)}</Text>
            <Text style={type.small}>{formatTime(game.endTimeUTC)}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.h3} numberOfLines={1}>{game.customerName}</Text>
            <Text style={type.small} numberOfLines={1}>
              {courtsLabel(game)}{game.bookingCode ? ` · Code ${game.bookingCode}` : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={styles.price}>{rupees(game.totalAmount)}</Text>
            {game.checkedInAt ? <Badge label="CHECKED IN" tone="success" /> : null}
            {game.isOffline ? <Badge label="WALK-IN" tone="warning" /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={10} style={styles.link} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[type.label, { color: colors.accent }]}>{label}</Text>
      <ChevronRight size={14} color={colors.accent} />
    </Pressable>
  );
}

const styles = createStyles(() => ({
  scroll: { padding: space.lg, paddingBottom: 48 },
  block: { marginTop: space.lg },
  blockSm: { marginTop: space.md },
  sectionTop: { marginTop: space.xxl },

  hero: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  heroLabel: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.onAccent, opacity: 0.75 },
  heroValue: { fontFamily: fonts.display, fontSize: 40, letterSpacing: 0.5, color: colors.onAccent },
  heroHint: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.onAccent, opacity: 0.8 },

  link: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  codeResult: { marginTop: space.sm, minHeight: 20 },
  codeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },

  // Live now: a dark turf-green panel in both themes, so its text colours are fixed.
  live: { backgroundColor: '#0F3D2A', borderRadius: radius.lg, padding: space.lg, gap: space.md },
  liveHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#4ADE80' },
  liveTitle: { flex: 1, fontFamily: fonts.display, fontSize: 20, letterSpacing: 0.4, textTransform: 'uppercase', color: '#FFFFFF' },
  liveMuted: { fontFamily: fonts.bodyMedium, fontSize: 13, color: 'rgba(255,255,255,0.75)' },
  liveCard: { backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, padding: space.md, gap: 4 },
  liveCourt: { flex: 1, fontFamily: fonts.condensedBlack, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: '#86EFAC' },
  liveLeft: { fontFamily: fonts.bodySemi, fontSize: 13, color: '#FFFFFF' },
  liveName: { fontFamily: fonts.bodyBold, fontSize: 18, color: '#FFFFFF' },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden', marginTop: 6 },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: '#4ADE80' },
  soonDivider: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: space.md },
  soonTitle: { textTransform: 'uppercase', letterSpacing: 1, fontSize: 12, marginBottom: space.sm },
  soonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  soonTime: { width: 72, fontFamily: fonts.bodySemi, fontSize: 14, color: '#FFFFFF' },
  soonName: { fontFamily: fonts.bodySemi, fontSize: 15, color: '#FFFFFF' },
  idle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  idleDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted },

  game: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.sm,
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
  },
  gameLive: { borderColor: colors.primaryLine, backgroundColor: colors.mint },
  gameTime: { width: 72, gap: 2 },
  price: { fontFamily: fonts.display, fontSize: 18, color: colors.accent },


}));
