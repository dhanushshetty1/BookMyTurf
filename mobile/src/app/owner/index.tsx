import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle, Building2, Calendar, CheckCircle2, ChevronRight, Circle, Clock, Edit2, Image as ImageIcon,
  Layout, MapPin, Phone, Plus, UserRound, Zap, type LucideIcon,
} from 'lucide-react-native';
import {
  Alert, AppSwitch, Button, Card, EmptyState, IconButton, Loader, SectionHeader, Segmented, Sheet, TurfStatusBadge,
} from '../../components/ui';
import { colors, fonts, radius, space, type, createStyles } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { brandMark } from '../../components/ui/brand';
import { TurfFormSheet } from '../../components/owner/TurfFormSheet';
import { CourtFormSheet } from '../../components/owner/CourtFormSheet';
import { ManageSlotsSheet, type SlotsTarget } from '../../components/owner/ManageSlotsSheet';
import { CourtSetCard } from '../../components/owner/CourtSetCard';
import { CourtSetFormSheet } from '../../components/owner/CourtSetFormSheet';
import { SportIcon } from '../../components/ui/SportIcon';
import { apiErrorMessage } from '../../services/api';
import { groupCourts, type CourtSet } from '../../utils/courtSets';
import { OfflineBookingSheet } from '../../components/owner/OfflineBookingSheet';
import { OwnerToday } from '../../components/owner/OwnerToday';
import { OwnerBookingsList } from '../../components/owner/OwnerBookingsList';
import { OwnerOffers } from '../../components/owner/OwnerOffers';
import { WalkInMoment, type SavedWalkIn } from '../../components/owner/OwnerMoments';
import { VenueLiveMoment } from '../../components/owner/VenueLiveMoment';
import { bookingService, turfService } from '../../services';
import { useAppSelector } from '../../store';
import { resolveImageUrl } from '../../utils/imageUrl';
import { courtCaption, formatTime, rupees, sportLabel } from '../../utils/format';
import { slotsStatus } from '../../utils/ownerCourts';
import { useNow } from '../../utils/useNow';
import { venueLive, venueLiveKey } from '../../utils/accountMoments';
import AsyncStorage from '@react-native-async-storage/async-storage';

type View_ = 'TODAY' | 'TURFS' | 'BOOKINGS' | 'OFFERS';
const SECTION_VIEWS: Record<string, View_> = { today: 'TODAY', venues: 'TURFS', bookings: 'BOOKINGS', offers: 'OFFERS' };

export default function OwnerScreen() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const router = useRouter();
  const [view, setView] = useState<View_>('TODAY');
  const [turfs, setTurfs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [updatingCourtId, setUpdatingCourtId] = useState<string | null>(null);
  const [turfForm, setTurfForm] = useState<{ open: boolean; turf: any | null }>({ open: false, turf: null });
  const [courtForm, setCourtForm] = useState<{ open: boolean; court: any | null }>({ open: false, court: null });
  const [slotsTarget, setSlotsTarget] = useState<SlotsTarget | null>(null);
  const [setForm, setSetForm] = useState<{ open: boolean; set: CourtSet | null }>({ open: false, set: null });
  const [chooserOpen, setChooserOpen] = useState(false);
  const [addingSetId, setAddingSetId] = useState<string | null>(null);
  // "Booked in" after a walk-in, with today's games and earnings (fetched after the save).
  const [walkIn, setWalkIn] = useState<SavedWalkIn | null>(null);
  const [walkInToday, setWalkInToday] = useState<{ games: number; earned: number } | null>(null);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [bookingsKey, setBookingsKey] = useState(0);
  // An entry code to look up on Bookings ("View booking" after a gate scan).
  const [findCode, setFindCode] = useState('');
  // The assistant's buttons and the day board open a section (`section`: today, venues, bookings,
  // offers), once per request; `code` searches Bookings for an entry code. `n` changes on every
  // tap, so the same button works twice.
  const { section: requestedSection, n: requestNo, code: requestedCode } = useLocalSearchParams<{ section?: string; n?: string; code?: string }>();
  const requestKey = requestedSection ? `${requestedSection}:${requestNo ?? ''}` : null;
  const [appliedRequest, setAppliedRequest] = useState<string | null>(null);
  if (requestKey && requestKey !== appliedRequest) {
    setAppliedRequest(requestKey);
    const wanted = SECTION_VIEWS[requestedSection!];
    if (wanted) setView(wanted);
    if (wanted === 'BOOKINGS') { setFindCode(requestedCode || ''); setBookingsKey((k) => k + 1); }
  }
  // "You're live": the venue it is showing for (once per venue on this phone).
  const [liveFor, setLiveFor] = useState<string | null>(null);
  const now = useNow();

  const fetchTurfs = useCallback(async () => {
    try { setTurfs(await turfService.getMyTurfs()); setLoadError(''); }
    catch (err) { console.error(err); setLoadError('Could not load your turf details. Check your connection and try again.'); }
    finally { setIsLoading(false); setRefreshing(false); }
  }, []);

  // Fetch on mount; the loader only sets state after its await resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (user?.role === 'OWNER') void fetchTurfs(); }, [fetchTurfs, user?.role]);

  const myTurf = turfs[0] || null;
  const live = venueLive(myTurf, now);
  const liveTurfId = live ? myTurf.id as string : null;
  // A new venue's first bookable courts: "You're live", once.
  useEffect(() => {
    if (!liveTurfId) return undefined;
    let active = true;
    AsyncStorage.getItem(venueLiveKey(liveTurfId)).then((seen) => {
      if (!active || seen) return;
      setLiveFor(liveTurfId);
      return AsyncStorage.setItem(venueLiveKey(liveTurfId), new Date().toISOString());
    }).catch(() => undefined);
    return () => { active = false; };
  }, [liveTurfId]);

  if (!user) return <Redirect href="/" />;
  if (user.role !== 'OWNER') return <Redirect href="/" />;

  const courts: any[] = myTurf?.courts || [];
  const isFuture = (slot: any) => new Date(slot.startTimeUTC).getTime() > now;
  const firstCourtWithoutSlots = courts.find((c) => !(c.slots || []).some(isFuture));
  // Courts of a set are scheduled together, so its slot manager opens for the whole set.
  const slotsTargetFor = (court: any): SlotsTarget => (court.courtSetId ? { courtSetId: court.courtSetId } : { courtId: court.id });
  const courtEntries = groupCourts<any>(courts, myTurf?.courtSets);
  // Guidance for new owners; hidden once everything is set up.
  const setupSteps: { label: string; done: boolean; action?: () => void }[] = myTurf ? [
    { label: 'Add turf photos', done: Boolean(myTurf.images?.length), action: () => setTurfForm({ open: true, turf: myTurf }) },
    { label: 'Add your first court', done: courts.length > 0, action: () => setChooserOpen(true) },
    {
      label: 'Open booking slots for every court',
      done: courts.length > 0 && !firstCourtWithoutSlots,
      action: firstCourtWithoutSlots ? () => setSlotsTarget(slotsTargetFor(firstCourtWithoutSlots)) : undefined,
    },
  ] : [];
  const setupIncomplete = setupSteps.some((step) => !step.done);

  const toggleCourt = async (court: any) => {
    setUpdatingCourtId(court.id);
    setActionError('');
    try {
      await turfService.toggleCourtStatus(court.id, court.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
      await fetchTurfs();
    } catch (err) {
      console.error(err);
      setActionError('Could not update court availability. Please try again.');
    } finally {
      setUpdatingCourtId(null);
    }
  };

  const addCourtToSet = async (set: CourtSet) => {
    setAddingSetId(set.id);
    setActionError('');
    try {
      await turfService.addCourtsToSet(set.id, 1);
      await fetchTurfs();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not add a court. Please try again.'));
    } finally {
      setAddingSetId(null);
    }
  };

  const refreshAll = () => { void fetchTurfs(); setBookingsKey((k) => k + 1); };
  const walkInSaved = (booking: SavedWalkIn) => {
    refreshAll();
    setWalkInToday(null);
    setTimeout(() => setWalkIn(booking), 350);
    bookingService.getOwnerOverview()
      .then((o) => setWalkInToday({ games: o.today.games, earned: o.today.revenue }))
      .catch(() => undefined);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.topBar}>
        <View style={styles.logoBadge}>
          <Image source={brandMark()} style={{ width: 52, height: 30 }} resizeMode="contain" accessibilityLabel="TurfArena" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.eyebrow}>Owner control</Text>
          <Text style={type.small} numberOfLines={1}>{user.name}</Text>
        </View>
        <IconButton icon={UserRound} label="Your profile" onPress={() => router.push('/owner/profile')} bg={colors.surfaceHigh} />
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Segmented value={view} onChange={setView} options={[{ value: 'TODAY', label: 'Today' }, { value: 'TURFS', label: 'My Turf' }, { value: 'BOOKINGS', label: 'Bookings' }, { value: 'OFFERS', label: 'Offers' }]} />
      </View>

      {view === 'TODAY' ? (
        <OwnerToday
          key={bookingsKey}
          onOfflineBooking={() => setOfflineOpen(true)}
          onOpenBookings={() => { setFindCode(''); setView('BOOKINGS'); }}
          onFindBooking={(code) => { setFindCode(code); setBookingsKey((k) => k + 1); setView('BOOKINGS'); }}
          onHelp={() => router.push('/chat')}
          onOpenBoard={() => router.push('/owner/board')}
        />
      ) : view === 'TURFS' ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchTurfs(); }} tintColor={colors.accent} />}
        >
          {isLoading ? <Loader message="Loading your turf..." /> : loadError ? (
            <Card>
              <Alert message={loadError} style={{ marginBottom: space.md }} />
              <Button title="Try again" variant="secondary" onPress={() => { setIsLoading(true); void fetchTurfs(); }} />
            </Card>
          ) : !myTurf ? (
            <Card style={{ marginTop: space.lg }}>
              <EmptyState
                icon={Building2}
                title="Register your turf"
                message="Add your venue, then its courts and booking slots. Players can book as soon as slots are open."
                action={<Button title="Register turf" icon={Plus} onPress={() => setTurfForm({ open: true, turf: null })} />}
              />
            </Card>
          ) : (
            <>
              {/* Turf header */}
              <View style={styles.turfCard}>
                <View style={styles.cover}>
                  {myTurf.images?.length
                    ? <Image source={{ uri: resolveImageUrl(myTurf.images[0]) }} style={StyleSheet.absoluteFill} />
                    : <ImageIcon size={36} color={colors.muted} />}
                  <LinearGradient colors={['rgba(6,20,14,0.1)', colors.surfaceFade]} style={StyleSheet.absoluteFill} />
                  <View style={styles.coverTop}>
                    <TurfStatusBadge status={myTurf.status} />
                    <IconButton icon={Edit2} label="Edit facility" onPress={() => setTurfForm({ open: true, turf: myTurf })} size={36} />
                  </View>
                  <Text style={styles.turfName} numberOfLines={2}>{myTurf.name}</Text>
                </View>
                <View style={styles.turfMeta}>
                  <MetaRow icon={MapPin} text={myTurf.address || myTurf.location} />
                  {myTurf.openingTime && myTurf.closingTime ? <MetaRow icon={Clock} text={`${formatTime(myTurf.openingTime)} – ${formatTime(myTurf.closingTime)}`} /> : null}
                  {myTurf.contactNumber ? <MetaRow icon={Phone} text={myTurf.contactNumber} /> : null}
                </View>
              </View>

              {/* Quick actions */}
              <View style={[styles.actions, styles.block]}>
                <ActionTile icon={Plus} label="Add court" onPress={() => setChooserOpen(true)} />
                <ActionTile icon={Zap} label="Walk-in booking" onPress={() => setOfflineOpen(true)} />
                <ActionTile icon={Edit2} label="Edit facility" onPress={() => setTurfForm({ open: true, turf: myTurf })} />
              </View>

              {/* Setup checklist */}
              {setupIncomplete ? (
                <Card style={styles.block} accent>
                  <Text style={type.eyebrow}>Finish setup</Text>
                  <Text style={[type.h3, { marginTop: 2, marginBottom: space.sm }]}>Get your turf ready for bookings</Text>
                  {setupSteps.map((step) => (
                    <Pressable
                      key={step.label}
                      onPress={step.done ? undefined : step.action}
                      disabled={step.done || !step.action}
                      style={styles.step}
                      accessibilityRole="button"
                      accessibilityState={{ checked: step.done }}
                    >
                      {step.done ? <CheckCircle2 size={18} color={colors.accent} /> : <Circle size={18} color={colors.muted} />}
                      <Text style={[type.body, { flex: 1, color: step.done ? colors.muted : colors.ink }, step.done && styles.stepDone]}>{step.label}</Text>
                      {!step.done && step.action ? <ChevronRight size={18} color={colors.accent} /> : null}
                    </Pressable>
                  ))}
                </Card>
              ) : null}

              {/* Courts */}
              <SectionHeader
                title="Courts"
                subtitle={courts.length ? `${courts.length} court${courts.length === 1 ? '' : 's'} · switch off to pause bookings` : undefined}
                style={styles.sectionTop}
              />
              {courts.length === 0 ? (
                <Card>
                  <EmptyState icon={Layout} title="No courts yet" message="Add courts (football, cricket, tennis, badminton…) so players can book them." action={<Button title="Add court" icon={Plus} onPress={() => setChooserOpen(true)} />} />
                </Card>
              ) : courtEntries.map((entry) => {
                if (entry.kind === 'set') {
                  return (
                    <CourtSetCard
                      key={entry.key}
                      set={entry.set}
                      courts={entry.courts}
                      now={now}
                      busyCourtId={updatingCourtId}
                      addingCourt={addingSetId === entry.set.id}
                      onToggleCourt={(court) => void toggleCourt(court)}
                      onManageSlots={() => setSlotsTarget({ courtSetId: entry.set.id })}
                      onEdit={() => setSetForm({ open: true, set: entry.set })}
                      onAddCourt={() => void addCourtToSet(entry.set)}
                    />
                  );
                }
                const court = entry.court;
                const active = court.status === 'ACTIVE';
                const schedule = slotsStatus([court], now);
                const warn = !active || schedule.warn;
                return (
                  <View key={court.id} style={[styles.court, !active && styles.courtInactive]}>
                    <View style={styles.courtTop}>
                      <View style={styles.courtThumb}>
                        {court.images?.length
                          ? <Image source={{ uri: resolveImageUrl(court.images[0]) }} style={StyleSheet.absoluteFill} />
                          : <ImageIcon size={22} color={colors.muted} />}
                      </View>
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={type.h3} numberOfLines={1}>{court.name}</Text>
                        {/* Skip the sport line when the court is simply named after its sport. */}
                        {courtCaption(court, false) !== String(court.name || '').trim() ? <Text style={styles.courtSport}>{sportLabel(court.type)}</Text> : null}
                        <Text style={type.small} numberOfLines={1}>
                          {rupees(court.pricePerHour)}/hr · Weekend {rupees(court.weekendPricePerHour || court.pricePerHour)}
                          {court.allowHalfCourtBooking ? ` · Half ${rupees(court.halfCourtPricePerHour)}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'center', gap: 2 }}>
                        <AppSwitch
                          value={active}
                          onValueChange={() => toggleCourt(court)}
                          disabled={updatingCourtId === court.id}
                          accessibilityLabel={`${active ? 'Pause' : 'Reopen'} ${court.name}`}
                        />
                        <Text style={[type.label, { fontSize: 11, color: active ? colors.accent : colors.muted }]}>{active ? 'Open' : 'Paused'}</Text>
                      </View>
                    </View>

                    <View style={[styles.courtStatus, styles.inline]}>
                      {warn ? <AlertTriangle size={14} color={colors.warning} /> : <Calendar size={14} color={colors.muted} />}
                      <Text style={[type.small, { flex: 1 }, warn && { color: colors.warning }]}>
                        {active ? schedule.text : 'Paused: players can’t book this court'}
                      </Text>
                    </View>

                    <View style={styles.courtActions}>
                      <Button title="Manage slots" icon={Calendar} small variant={schedule.warn ? 'primary' : 'dark'} onPress={() => setSlotsTarget({ courtId: court.id })} style={{ flex: 1 }} />
                      <Button title="Edit" icon={Edit2} small variant="secondary" onPress={() => setCourtForm({ open: true, court })} />
                    </View>
                  </View>
                );
              })}
              <Alert message={actionError} style={{ marginTop: space.md }} />
            </>
          )}
        </ScrollView>
      ) : view === 'OFFERS' ? (
        <OwnerOffers />
      ) : (
        <OwnerBookingsList key={bookingsKey} initialSearch={findCode} />
      )}

      {turfForm.open ? <TurfFormSheet visible turf={turfForm.turf} onClose={() => setTurfForm({ open: false, turf: null })} onSaved={refreshAll} /> : null}
      {myTurf && courtForm.open ? (
        <CourtFormSheet
          visible
          turfId={myTurf.id}
          court={courtForm.court}
          onClose={() => setCourtForm({ open: false, court: null })}
          onSaved={refreshAll}
          onUseCourtSet={() => { setCourtForm({ open: false, court: null }); setSetForm({ open: true, set: null }); }}
        />
      ) : null}
      {myTurf && setForm.open ? (
        <CourtSetFormSheet
          visible
          turfId={myTurf.id}
          set={setForm.set}
          courtCount={setForm.set ? courts.filter((c) => c.courtSetId === setForm.set?.id).length : 0}
          onClose={() => setSetForm({ open: false, set: null })}
          onSaved={refreshAll}
        />
      ) : null}
      <Sheet visible={chooserOpen} onClose={() => setChooserOpen(false)} title="What are you adding?">
        <View style={{ gap: space.md }}>
          <ChooserOption
            sport="FOOTBALL"
            title="A football or cricket court"
            text="One court at a time, with an optional half-court booking."
            onPress={() => { setChooserOpen(false); setCourtForm({ open: true, court: null }); }}
          />
          <ChooserOption
            sport="TENNIS"
            title="Tennis, pickleball or badminton courts"
            text="Add many identical courts at once, priced and scheduled together. Players book any free court."
            onPress={() => { setChooserOpen(false); setSetForm({ open: true, set: null }); }}
          />
        </View>
      </Sheet>
      {slotsTarget ? <ManageSlotsSheet visible target={slotsTarget} onClose={() => setSlotsTarget(null)} onChanged={() => void fetchTurfs()} /> : null}
      {offlineOpen ? <OfflineBookingSheet visible onClose={() => setOfflineOpen(false)} onSaved={walkInSaved} /> : null}
      {walkIn ? (
        <WalkInMoment
          walkIn={walkIn}
          today={walkInToday}
          onClose={() => setWalkIn(null)}
          onAddAnother={() => { setWalkIn(null); setTimeout(() => setOfflineOpen(true), 350); }}
          onSchedule={() => { setWalkIn(null); setView('TODAY'); }}
        />
      ) : null}
      {/* Waits for any open sheet (slots are usually opened in one) to close first. */}
      {live && liveFor === myTurf?.id && !slotsTarget && !turfForm.open && !courtForm.open && !setForm.open && !chooserOpen && !offlineOpen && !walkIn ? (
        <VenueLiveMoment
          turf={myTurf}
          live={live}
          onClose={() => setLiveFor(null)}
          onView={() => { setLiveFor(null); router.push({ pathname: '/turf/[id]', params: { id: myTurf.id } }); }}
        />
      ) : null}
    </SafeAreaView>
  );
}

function MetaRow({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  useTheme();
  return (
      <View style={styles.inline}>
        <Icon size={14} color={colors.accent} />
        <Text style={[type.small, { flex: 1, color: colors.inkSoft }]} numberOfLines={1}>{text}</Text>
      </View>
    );
}

function ChooserOption({ sport, title, text, onPress }: { sport: 'FOOTBALL' | 'TENNIS'; title: string; text: string; onPress: () => void }) {
  useTheme();
  return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.chooser, pressed && { borderColor: colors.accent }]} accessibilityRole="button" accessibilityLabel={title}>
        <View style={styles.actionIcon}><SportIcon name={sport} color={colors.accent} size={22} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3}>{title}</Text>
          <Text style={type.small}>{text}</Text>
        </View>
        <ChevronRight size={20} color={colors.accent} />
      </Pressable>
    );
}

function ActionTile({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  useTheme();
  return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.actionTile, pressed && styles.actionTilePressed]} accessibilityRole="button" accessibilityLabel={label}>
        <View style={styles.actionIcon}><Icon size={18} color={colors.accent} /></View>
        <Text style={styles.actionLabel} numberOfLines={1}>{label}</Text>
      </Pressable>
    );
}

const styles = createStyles(() => ({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  logoBadge: { paddingHorizontal: 2 },
  scroll: { padding: space.lg, paddingBottom: 48 },
  block: { marginTop: space.lg },
  sectionTop: { marginTop: space.xxl },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  turfCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cover: { height: 170, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  coverTop: { position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  turfName: {
    position: 'absolute', left: space.lg, right: space.lg, bottom: space.md,
    fontFamily: fonts.display, fontSize: 26, letterSpacing: 0.4, textTransform: 'uppercase', color: colors.onPhoto,
  },
  turfMeta: { padding: space.lg, gap: space.sm },

  actions: { flexDirection: 'row', gap: space.sm },
  chooser: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surfaceHigh },
  actionTile: {
    flex: 1, alignItems: 'center', gap: space.sm, paddingVertical: space.lg, paddingHorizontal: space.xs,
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
  },
  actionTilePressed: { borderColor: colors.accent, backgroundColor: colors.surfaceHigh },
  actionIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.inkSoft },

  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  stepDone: { textDecorationLine: 'line-through' },

  court: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.md },
  courtInactive: { opacity: 0.7 },
  courtTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  courtThumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.surfaceHigh, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  courtSport: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent },
  courtStatus: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  courtActions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
}));
