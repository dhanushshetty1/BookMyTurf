import React, { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ChevronDown, Clock, CreditCard, Info, LayoutGrid, MapPin } from 'lucide-react-native';
import { Alert, Button, EmptyState, FadeIn, IconButton, Segmented, Skeleton } from '../../../components/ui';
import { PhoneSignInSheet } from '../../../components/auth/PhoneSignInSheet';
import { PeriodTabs, usePeriodPick } from '../../../components/turf/PeriodTabs';
import { DateStrip } from '../../../components/turf/DateStrip';
import { CourtSetTimes, type AnyCourtPick } from '../../../components/turf/CourtSetTimes';
import { CourtPickerSheet } from '../../../components/turf/CourtPickerSheet';
import { BookingBar, BOOKING_BAR_HEIGHT } from '../../../components/booking/BookingBar';
import { CartSheet, type CartLine } from '../../../components/booking/CartSheet';
import { CheckoutOffers, OffersSignInNote } from '../../../components/offers/CheckoutOffers';
import { OfferStrip } from '../../../components/offers/OfferStrip';
import { SlotOfferPrice } from '../../../components/offers/SlotOfferPrice';
import { useVenueOffers } from '../../../components/offers/useVenueOffers';
import { HappyHourNote } from '../../../components/offers/HappyHourNote';
import { happyHourNotes } from '../../../services/offers';
import { useCheckoutQuote } from '../../../utils/useCheckoutQuote';
import type { BookingOrderItem } from '../../../services';
import { BookingDetailsSheet, type BookingDetailsData } from '../../../components/booking/BookingDetailsSheet';
import { RazorpayCheckout, type RazorpaySuccess } from '../../../components/booking/RazorpayCheckout';
import { PaymentResult, type PaymentOutcome } from '../../../components/booking/PaymentResult';
import { colors, fonts, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { paymentService } from '../../../services';
import { bookingsResource, turfResource, turfsResource, useResource } from '../../../lib/appData';
import { haptics } from '../../../lib/haptics';
import { apiErrorMessage } from '../../../services/api';
import { CONFIG } from '../../../lib/config';
import { useAppSelector } from '../../../store';
import { dayKeyDate, dayKeyMonth, formatDateLabel, formatTime, getHourInIndia, rupees, slotTimeRange, sportLabel, toIsoDateKey, todayIsoInIndia } from '../../../utils/format';
import { courtSetDetails, groupCourts, setDates, setScheduleDates, setTimesForDate, type CourtEntry } from '../../../utils/courtSets';
import { useLiveAvailability } from '../../../lib/liveAvailability';
import { askForGameReminders } from '../../../lib/reminders';
import { lastBookedCourtId } from '../../../utils/bookings';
import { initialSelection } from '../../../utils/turfStart';
import { periodEmptyNote, periodView, usualPeriod } from '../../../utils/slotPeriods';
import { venueCourtRows, type VenueCourtRow } from '../../../utils/venueList';
import { bookingAmountForSlot, courtRateForDate, firstDisplayDate, halfCourtRateForDate, type BookingType } from '../../../utils/pricing';
import { useNow } from '../../../utils/useNow';

type CartItem = { courtId: string; slotId: string; bookingType: BookingType };
type SetEntry = Extract<CourtEntry<any>, { kind: 'set' }>;

/** Times in order: a booking mixes "any court" picks and chosen courts, which the server returns in cart order. */
const byStartTime = (a: any, b: any) => Date.parse(a.slot?.startTimeUTC) - Date.parse(b.slot?.startTimeUTC);

const toSuccessData = (turf: any, group: any, amount: number, offer: { title: string; discount: number } | null | undefined, testPayment = false): BookingDetailsData => ({
  bookings: [...(group?.bookings || [])].sort(byStartTime).map((booking: any) => ({
    booking,
    courtName: booking.court?.name,
    courtType: booking.court?.type,
    date: toIsoDateKey(booking.slot?.startTimeUTC),
    timeRange: slotTimeRange(booking.slot),
    amount: booking.totalAmount,
    bookingType: booking.bookingType,
  })),
  turfName: turf.name,
  location: turf.location,
  mapsUrl: turf.googleMapsUrl,
  amount,
  saved: offer ? { amount: offer.discount, title: offer.title } : null,
  testPayment,
});

/**
 * Booking on one screen: the court at the top (tap to switch), then full / half court, the
 * date and the part of the day, which stay put while only the times scroll; the bar at the
 * bottom shows what you picked and books it.
 *
 * Venue cards open this screen directly; the venue page (address, facilities, photos) is
 * one tap away on the venue name.
 *
 * Params: `courtId` opens that court (or its court set), also when it changes later (a court
 * chosen on the venue page comes back here); `at` ("HH:mm", from Book again) also picks that
 * time on the court's next open day.
 */
export default function BookScreen() {
  useTheme();
  // `at` is a time of day ("Book again"); the assistant's buttons send an exact `slotId` or a `courtSetId`.
  const { id, courtId: requestedCourtId, at: requestedTime, slotId: requestedSlotId, courtSetId: requestedSetId } = useLocalSearchParams<{ id: string; courtId?: string; at?: string; slotId?: string; courtSetId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const user = useAppSelector((s) => s.auth.user);

  // The turf is usually already here from the venue page or the card that was touched.
  const turfSource = turfResource(id ?? '');
  const turfState = useResource(turfSource);
  const turf = turfState.data;
  const preview = useResource(turfsResource, { fetch: false }).data?.find((t: any) => t.id === id);
  const myBookings = useResource(user ? bookingsResource(user.id) : null).data?.bookings;
  const fetchTurf = useCallback(() => turfSource.refresh(), [turfSource]);

  const [initialised, setInitialised] = useState(false);
  const [selectedCourtId, setSelectedCourtId] = useState<string | null>(null);
  // Court sets (tennis / pickleball / badminton) are booked by time: "any court" or a chosen one.
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [bookingType, setBookingType] = useState<BookingType>('FULL');
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [anyPicks, setAnyPicks] = useState<AnyCourtPick[]>([]);
  const [courtSheetOpen, setCourtSheetOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [checkoutOptions, setCheckoutOptions] = useState<Record<string, unknown> | null>(null);
  const [successData, setSuccessData] = useState<BookingDetailsData | null>(null);
  const [result, setResult] = useState<PaymentOutcome | null>(null);
  const [checking, setChecking] = useState(false);
  // A payment the app couldn't confirm yet: kept so "Check again" can ask the server again.
  const unconfirmed = useRef<{ order: any; response: RazorpaySuccess } | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  // A coupon code the player applied at checkout ('' for none).
  const [appliedCode, setAppliedCode] = useState('');
  const pendingOrder = useRef<any>(null);

  // First time the turf is here: the court asked for, else the one last booked here, else the
  // only one; from Book again, with the usual time picked. Otherwise ask which court.
  if (turf && !initialised) {
    setInitialised(true);
    const start = initialSelection(turf, {
      requestedCourtId,
      lastCourtId: myBookings ? lastBookedCourtId(myBookings, turf.id) : null,
      requestedTime,
      requestedSlotId,
      requestedSetId,
      now,
    });
    if (start.setId) setSelectedSetId(start.setId);
    if (start.courtId) setSelectedCourtId(start.courtId);
    if (start.date) setSelectedDate(start.date);
    if (start.slot) setCartItems([{ courtId: start.courtId!, slotId: start.slot.id, bookingType: 'FULL' }]);
    if (!start.setId && !start.courtId) setCourtSheetOpen(true);
  }

  // A court chosen later on the venue page returns here with a new `courtId`.
  const [appliedCourtParam, setAppliedCourtParam] = useState(requestedCourtId);
  if (turf && initialised && requestedCourtId !== appliedCourtParam) {
    setAppliedCourtParam(requestedCourtId);
    const next = initialSelection(turf, { requestedCourtId, now });
    if (next.setId || next.courtId) {
      setSelectedSetId(next.setId ?? null);
      setSelectedCourtId(next.courtId ?? null);
      setBookingType('FULL');
      setCourtSheetOpen(false);
    }
  }

  // The Morning / Afternoon / Evening tab the player chose, for this court and date only.
  const [pickedPeriod, pickPeriod] = usePeriodPick(`${selectedSetId ?? selectedCourtId}:${selectedDate}`);

  // Keep the day on screen fresh while it is open (paused while paying or signing in). The
  // day is only known once the turf is here, so it is kept in state and set further down.
  const [liveDate, setLiveDate] = useState<string | null>(null);
  const live = useLiveAvailability(id, liveDate, !isPaying && !checkoutOptions && !signInOpen);

  // What checkout sends (courts chosen by name, and "any court" picks), and its price from the
  // server with the best offer applied.
  const orderItems: BookingOrderItem[] = [...cartItems, ...anyPicks.map(({ courtSetId, startTimeUTC }) => ({ courtSetId, startTimeUTC }))];
  const checkout = useCheckoutQuote(id, orderItems, appliedCode, Boolean(user));
  const shownQuote = checkout.quote || checkout.lastQuote;

  const back = () => router.back();
  const openVenue = () => router.push({ pathname: '/turf/[id]', params: { id: id! } });
  const venueOffers = useVenueOffers(id);

  if (!turf) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
          <View style={styles.headerRow}>
            <IconButton icon={ArrowLeft} label="Go back" onPress={back} />
            <View style={{ flex: 1, gap: 6 }}>
              {preview ? <Text style={type.eyebrow} numberOfLines={1}>{preview.name}</Text> : <Skeleton width="45%" height={13} />}
              <Skeleton width="65%" height={24} />
            </View>
          </View>
        </View>
        <View style={[styles.controls, { gap: space.md }]}>
          {turfState.error ? (
            <>
              <EmptyState icon={MapPin} title="We could not open this turf" message={apiErrorMessage(turfState.error, 'Failed to load turf details.')} />
              <Button title="Try again" onPress={() => void fetchTurf()} />
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} width={66} height={84} radius={radius.md} />)}
              </View>
              <Skeleton height={56} radius={radius.md} />
              <View style={styles.slotGrid}>
                {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} width="48.5%" height={46} radius={radius.md} />)}
              </View>
            </>
          )}
        </View>
      </View>
    );
  }

  const courts: any[] = turf.courts || [];
  const activeCourts = courts.filter((c) => c.status === 'ACTIVE');
  const courtRows = venueCourtRows(turf, now);
  const canSwitchCourt = courtRows.length > 1;
  const setEntry = groupCourts(activeCourts, turf.courtSets).find((e): e is SetEntry => e.kind === 'set' && e.set.id === selectedSetId);
  const selectedCourt = setEntry ? undefined : courts.find((c) => c.id === selectedCourtId);
  const courtIsActive = selectedCourt?.status === 'ACTIVE';
  const chosenSlotIds = new Set(cartItems.map((item) => item.slotId));
  const todayKey = todayIsoInIndia(now);

  const isFuture = (slot: any) => Date.parse(slot.startTimeUTC) > now;
  // A half-booked slot can still be booked as the other half.
  const isBookable = (slot: any) => slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && Boolean(selectedCourt?.allowHalfCourtBooking));
  const slotIsOpen = (slot: any) => isBookable(slot) && isFuture(slot);

  // Dates: every day with a future time on this court (or set); days with nothing left to book
  // show as Full. The picked date, if this court has it, else its first day with an open time.
  const courtSlots: any[] = courtIsActive ? (selectedCourt.slots || []).filter(isFuture) : [];
  const dayOf = (s: any) => toIsoDateKey(s.startTimeUTC);
  const dates = setEntry ? setScheduleDates(setEntry.courts, now) : Array.from(new Set(courtSlots.map(dayOf))).sort();
  const openDates = new Set(setEntry ? setDates(setEntry.courts, now) : courtSlots.filter(slotIsOpen).map(dayOf));
  const fullDates = new Set(dates.filter((d) => !openDates.has(d)));
  const date = selectedDate && dates.includes(selectedDate) ? selectedDate : (setEntry ? dates.find((d) => openDates.has(d)) : firstDisplayDate(selectedCourt, now)) ?? null;
  if (date !== liveDate) setLiveDate(date);

  // The day's times, split into Morning / Afternoon / Evening.
  const daySlots = courtSlots.filter((s) => toIsoDateKey(s.startTimeUTC) === date).sort((a, b) => Date.parse(a.startTimeUTC) - Date.parse(b.startTimeUTC));
  // Tabs open on the part of the day the player usually plays, when it has a free time.
  const usual = usualPeriod((myBookings || []).filter((b: any) => b.bookingStatus !== 'CANCELLED').map((b: any) => getHourInIndia(b.slot?.startTimeUTC)));
  const slotView = periodView(daySlots, (s: any) => getHourInIndia(s.startTimeUTC), slotIsOpen, pickedPeriod, usual);
  const setRows = setEntry && date ? setTimesForDate(setEntry.courts, date, now) : [];
  const setView = periodView(setRows, (row) => getHourInIndia(row.start), (row) => row.free.length > 0, pickedPeriod, usual);
  const view = setEntry ? setView : slotView;
  // Open times on the chosen day that a happy-hours offer covers (said once above the times).
  const dayOfferSlots = setEntry ? setRows.flatMap((row) => row.free.map((f) => f.slot)) : daySlots.filter(slotIsOpen);
  const dayNotes = happyHourNotes(dayOfferSlots);
  const dayHasTimes = setEntry ? setRows.length > 0 : daySlots.length > 0;

  // What the header shows for the court (or set) being booked.
  const rateCourt = setEntry ? setEntry.courts[0] : courtIsActive ? selectedCourt : null;
  const fullRate = rateCourt ? courtRateForDate(rateCourt, date) : null;
  const halfRate = courtIsActive ? halfCourtRateForDate(selectedCourt, date) : null;
  const headerRate = bookingType === 'HALF' && halfRate ? halfRate : fullRate;
  const courtTitle = setEntry ? setEntry.set.name : selectedCourt?.name || 'Choose a court';
  const courtDetail = setEntry
    ? [`${sportLabel(setEntry.set.type)} · ${setEntry.courts.length} court${setEntry.courts.length === 1 ? '' : 's'}`, courtSetDetails(setEntry.set)].filter(Boolean).join(' · ')
    : selectedCourt ? sportLabel(selectedCourt.type) : `${courtRows.length} courts`;

  const cartDetails = (item: CartItem) => {
    const court = courts.find((c) => c.id === item.courtId);
    const slot = court?.slots?.find((s: any) => s.id === item.slotId);
    return { court, slot };
  };
  const cartItemAmount = (item: CartItem) => {
    const { court, slot } = cartDetails(item);
    return court && slot ? bookingAmountForSlot(court, slot, item.bookingType) : 0;
  };
  /** A picked time is still bookable at `at` (nobody else took it, it hasn't started). */
  const itemStillOpen = (item: CartItem, at: number) => {
    const { court, slot } = cartDetails(item);
    return Boolean(court && slot && court.status === 'ACTIVE' && Date.parse(slot.startTimeUTC) > at
      && (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && item.bookingType === 'HALF' && court.allowHalfCourtBooking)));
  };
  /** The "any court" picks that still fit: each time needs that many courts free after the courts chosen by name. */
  const anyPicksThatFit = (at: number) => {
    const used = new Map<string, number>();
    return anyPicks.filter((pick) => {
      const key = `${pick.courtSetId}|${pick.startTimeUTC}`;
      const wanted = (used.get(key) || 0) + 1;
      used.set(key, wanted);
      const setCourts = courts.filter((c) => c.courtSetId === pick.courtSetId);
      const row = setTimesForDate(setCourts, toIsoDateKey(pick.startTimeUTC), at, chosenSlotIds).find((r) => r.start === pick.startTimeUTC);
      return Boolean(row && row.free.length >= wanted);
    });
  };

  // A time someone else just took (seen in a refresh) leaves the booking at once, with a note,
  // instead of failing at payment. Not while paying: our own hold makes the slot look taken.
  if (!isPaying && !checkoutOptions) {
    const lost = cartItems.filter((item) => !itemStillOpen(item, now));
    const fitting = anyPicksThatFit(now);
    if (lost.length || fitting.length < anyPicks.length) {
      if (lost.length) setCartItems((items) => items.filter((item) => !lost.some((l) => l.slotId === item.slotId)));
      if (fitting.length < anyPicks.length) setAnyPicks(fitting);
      const lostSlot = lost.length === 1 && fitting.length === anyPicks.length ? cartDetails(lost[0]).slot : null;
      setError(lostSlot
        ? `${slotTimeRange(lostSlot)} is no longer available, so it was taken out of your booking.`
        : 'Some times you picked are no longer available, so they were taken out of your booking.');
    }
  }

  const cartTotal = cartItems.reduce((sum, item) => sum + cartItemAmount(item), 0) + anyPicks.reduce((sum, pick) => sum + pick.amount, 0);
  // What the player pays: the server's price after offers once it has answered for this cart.
  const payTotal = shownQuote && !checkout.loading ? shownQuote.total : cartTotal;
  const cartCount = cartItems.length + anyPicks.length;
  const setName = (courtSetId: string) => (turf.courtSets || []).find((set: any) => set.id === courtSetId)?.name || 'Court set';
  // The bar's button: "Book 7:00 PM" for one time, "Book 2 slots" for more.
  const onlyItem = cartCount === 1 ? (cartItems[0] ? cartDetails(cartItems[0]).slot : anyPicks[0]) : null;
  const bookTitle = cartCount === 0 ? 'Book' : onlyItem ? `Book ${formatTime(onlyItem.startTimeUTC)}` : `Book ${cartCount} slots`;

  const cartLines: CartLine[] = [
    ...anyPicks.map((pick, index) => {
      const time = slotTimeRange({ startTimeUTC: pick.startTimeUTC, endTimeUTC: pick.endTimeUTC });
      return {
        key: `${pick.courtSetId}-${pick.startTimeUTC}-${index}`,
        start: pick.startTimeUTC,
        time,
        detail: `${formatDateLabel(pick.startTimeUTC)} · ${setName(pick.courtSetId)} · Any free court`,
        amount: pick.amount,
        removeLabel: `Remove any court at ${time}`,
        onRemove: () => setAnyPicks((picks) => picks.filter((_, i) => i !== index)),
      };
    }),
    ...cartItems.flatMap((item) => {
      const { court, slot } = cartDetails(item);
      if (!court || !slot) return [];
      return [{
        key: item.slotId,
        start: slot.startTimeUTC,
        time: slotTimeRange(slot),
        detail: `${formatDateLabel(slot.startTimeUTC)} · ${court.name} · ${item.bookingType === 'HALF' ? 'Half' : 'Full'}`,
        amount: cartItemAmount(item),
        removeLabel: `Remove ${court.name} ${slotTimeRange(slot)}`,
        onRemove: () => setCartItems((items) => items.filter((e) => e.slotId !== item.slotId)),
      }];
    }),
  ].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  /** Switch court (or court set) from the sheet; the picked times stay in the booking. */
  const pickCourt = (row: VenueCourtRow) => {
    haptics.select();
    setCourtSheetOpen(false);
    setError('');
    if (row.setId) {
      setSelectedSetId(row.setId);
      setSelectedCourtId(null);
    } else {
      setSelectedSetId(null);
      setSelectedCourtId(row.court.id);
    }
    setBookingType('FULL');
  };
  const isCurrentCourt = (row: VenueCourtRow) => (row.setId ? row.setId === selectedSetId : !selectedSetId && row.court.id === selectedCourtId);

  /** Tap a time to add it to the booking, tap it again to take it out. */
  const toggleSlot = (slot: any) => {
    if (!selectedCourt) return;
    haptics.select();
    setError('');
    setCartItems((items) => (items.some((i) => i.slotId === slot.id)
      ? items.filter((i) => i.slotId !== slot.id)
      // A half-booked slot can only be the other half.
      : [...items, { courtId: selectedCourt.id, slotId: slot.id, bookingType: slot.status === 'PARTIALLY_BOOKED' ? 'HALF' : bookingType }]));
  };

  /** Full / half court: what new times are added as, and what this court's picked times switch to. */
  const changeBookingType = (next: BookingType) => {
    setBookingType(next);
    setError('');
    setCartItems((items) => items.map((item) => {
      if (item.courtId !== selectedCourt?.id) return item;
      const slot = cartDetails(item).slot;
      // Only a fully free slot can switch to full court.
      return next === 'HALF' || slot?.status === 'AVAILABLE' ? { ...item, bookingType: next } : item;
    }));
  };

  /** Show the payment result screen, and settle the list and Bookings to match. */
  const showOutcome = (outcome: PaymentOutcome) => {
    if (outcome.kind === 'success' || outcome.kind === 'refunding') {
      setCartItems([]);
      setAnyPicks([]);
    }
    if (outcome.kind === 'success') {
      setAppliedCode('');
      haptics.success();
    } else if (outcome.kind !== 'cancelled') haptics.warning();
    // Your bookings changed (or may have): Home, Bookings and Profile pick it up at once.
    if (user && outcome.kind !== 'failed' && outcome.kind !== 'cancelled') void bookingsResource(user.id).refresh();
    setResult(outcome);
  };

  const finishPayment = (outcome: PaymentOutcome | null, message = '') => {
    // Paid (or maybe paid): take those times out of the list now, before the refresh below shows
    // them as booked, or the check above would report your own booking as "no longer available".
    if (outcome && outcome.kind !== 'failed' && outcome.kind !== 'cancelled') {
      setCartItems([]);
      setAnyPicks([]);
    }
    setIsPaying(false);
    setCheckoutOptions(null);
    pendingOrder.current = null;
    if (message) { setError(message); haptics.warning(); }
    // Let the checkout modal close before the result screen comes up.
    if (outcome) setTimeout(() => showOutcome(outcome), 450);
    void fetchTurf();
  };

  /** Ask the server whether a payment went through: game on, refund on its way, or not known yet. */
  const settlePayment = async (order: any, response: RazorpaySuccess, note?: string): Promise<PaymentOutcome> => {
    try {
      const verified = await paymentService.verifyPayment({ bookingGroupId: order.bookingGroupId, ...response });
      unconfirmed.current = null;
      if (verified.bookingGroup?.bookingStatus !== 'CONFIRMED') return { kind: 'refunding', amount: order.displayAmount };
      return { kind: 'success', data: toSuccessData(turf, verified.bookingGroup, order.displayAmount, order.offer) };
    } catch (err: any) {
      unconfirmed.current = { order, response };
      // No response at all: the phone lost its connection.
      return { kind: 'unconfirmed', amount: order.displayAmount, offline: !err?.response, note };
    }
  };

  const checkAgain = async () => {
    const pending = unconfirmed.current;
    if (!pending) return;
    setChecking(true);
    const outcome = await settlePayment(pending.order, pending.response, 'Still not confirmed. Try again in a minute, or check Bookings later.');
    setChecking(false);
    showOutcome(outcome);
    void fetchTurf();
  };

  const closeResult = () => {
    const wasBooked = result?.kind === 'success';
    setResult(null);
    unconfirmed.current = null;
    // Right after a booking is the natural moment to offer game reminders (asked once).
    if (wasBooked) void askForGameReminders(user ? bookingsResource(user.id).getState().data?.bookings : undefined, user?.id);
  };

  // Failed or cancelled: the times are still in the list, so pay for them again.
  const retryPayment = () => {
    setResult(null);
    setTimeout(() => void startBooking(), 350);
  };

  const viewPass = () => {
    if (result?.kind !== 'success') return;
    const data = result.data;
    setResult(null);
    setTimeout(() => setSuccessData(data), 350);
  };

  const startBooking = async () => {
    if (cartCount === 0) { setError('Add at least one time to your booking first.'); return; }

    const stillValid = (item: CartItem) => itemStillOpen(item, Date.now());
    if (!cartItems.every(stillValid)) {
      setCartItems((items) => items.filter(stillValid));
      setError('One or more selected times are no longer available. Review your booking and try again.');
      void fetchTurf();
      return;
    }
    if (anyPicksThatFit(Date.now()).length < anyPicks.length) {
      setError('Fewer courts are free now at one of your times. Review your booking and try again.');
      void fetchTurf();
      return;
    }

    setError('');
    setIsPaying(true);
    try {
      const order = await paymentService.createOrder({
        turfId: turf.id,
        items: orderItems,
        ...(appliedCode ? { code: appliedCode } : {}),
      });
      if (order.mockPayment) {
        finishPayment({ kind: 'success', data: toSuccessData(turf, order.bookingGroup, order.displayAmount, order.offer, true) });
        return;
      }
      const key = order.key || CONFIG.RAZORPAY_KEY_ID;
      if (!key) {
        await paymentService.cancelPayment(order.bookingGroupId, 'Payment gateway is not configured').catch(() => undefined);
        throw new Error('Payment gateway is not configured.');
      }
      pendingOrder.current = order;
      setCheckoutOptions({
        key,
        amount: order.amount,
        currency: order.currency,
        name: order.name || 'TurfArena',
        description: order.description || 'Turf booking payment',
        order_id: order.orderId,
        prefill: order.prefill,
        // Offers the player's saved payment methods next time (when enabled on the Razorpay account).
        ...(order.customerId ? { customer_id: order.customerId, remember_customer: true } : {}),
        theme: { color: colors.green },
      });
    } catch (err: any) {
      setIsPaying(false);
      setError(apiErrorMessage(err, err?.message || 'Failed to start payment.'));
    }
  };

  const handleBooking = () => {
    // Signed out: sign in right here, keep what was picked, then carry on to payment.
    if (!user) { setSignInOpen(true); return; }
    void startBooking();
  };

  // From the booking list: let its sheet slide away before sign-in or checkout opens.
  const bookFromCart = () => {
    setCartOpen(false);
    setTimeout(handleBooking, 350);
  };

  const onCheckoutSuccess = async (response: RazorpaySuccess) => {
    const order = pendingOrder.current;
    setCheckoutOptions(null);
    if (!order) return;
    finishPayment(await settlePayment(order, response));
  };

  const cancelPending = async (reason: string, outcome: (amount: number) => PaymentOutcome) => {
    const order = pendingOrder.current;
    setCheckoutOptions(null);
    if (order) await paymentService.cancelPayment(order.bookingGroupId, reason).catch((e) => console.error(e));
    finishPayment(outcome(order?.displayAmount ?? payTotal));
  };

  const hasCourt = Boolean(setEntry || courtIsActive);
  // The struck price beside it already says an offer applied, so the label is just when ("7 Dec").
  const onlyDay = onlyItem ? toIsoDateKey(onlyItem.startTimeUTC) : '';
  const barLabel = cartCount === 0 ? 'Tap a time to add it to your booking' : onlyDay ? `${dayKeyDate(onlyDay)} ${dayKeyMonth(onlyDay)}` : `${cartCount} times`;

  return (
    // Any touch counts as activity, which keeps the availability checks running.
    <View style={{ flex: 1, backgroundColor: colors.bg }} onTouchStart={live.touch}>
      {/* The venue (tap for its details) and the court being booked (tap to switch) */}
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.headerRow}>
          <IconButton icon={ArrowLeft} label="Go back" onPress={back} />
          <View style={{ flex: 1 }}>
            <Pressable
              onPress={openVenue}
              hitSlop={6}
              style={({ pressed }) => [styles.venueLine, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={`${turf.name}. Venue details`}
            >
              <Text style={[type.eyebrow, { flexShrink: 1 }]} numberOfLines={1}>{turf.name}</Text>
              <Info size={14} color={colors.accent} strokeWidth={2.4} />
            </Pressable>
            <Pressable
              onPress={() => setCourtSheetOpen(true)}
              disabled={!canSwitchCourt}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={`${courtTitle}${canSwitchCourt ? '. Change court' : ''}`}
            >
              <View style={styles.courtLine}>
                <Text style={styles.courtName} numberOfLines={1}>{courtTitle}</Text>
                {canSwitchCourt ? <ChevronDown size={20} color={colors.accent} strokeWidth={2.6} /> : null}
              </View>
              <Text style={type.small} numberOfLines={1}>{courtDetail}</Text>
            </Pressable>
          </View>
          {headerRate ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.rate}>{rupees(headerRate)}</Text>
              <Text style={type.label}>Per hour</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Full / half court, date and part of the day stay in place */}
      {hasCourt ? (
        <View style={styles.controls}>
          {courtIsActive && selectedCourt.allowHalfCourtBooking ? (
            <Segmented
              value={bookingType}
              onChange={changeBookingType}
              options={[
                { value: 'FULL', label: 'Full court', sublabel: `${rupees(fullRate)}/hr` },
                { value: 'HALF', label: 'Half court', sublabel: `${rupees(halfRate)}/hr` },
              ]}
            />
          ) : null}
          {dates.length ? (
            <DateStrip dates={dates} fullDates={fullDates} selected={date} todayKey={todayKey} onSelect={(d) => { haptics.select(); setSelectedDate(d); }} />
          ) : null}
          {dayHasTimes ? <PeriodTabs counts={view.counts} value={view.period} onChange={pickPeriod} /> : null}
        </View>
      ) : null}

      {/* Only the times scroll */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.times, { paddingBottom: BOOKING_BAR_HEIGHT + Math.max(insets.bottom, space.md) + space.lg }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchTurf(); setRefreshing(false); }} tintColor={colors.accent} />}
      >
        {/* The day's happy hours, said once; on other days the venue's best offer */}
        {dayNotes.length ? <HappyHourNote slots={dayOfferSlots} style={{ marginBottom: space.md }} />
          : venueOffers.length ? <View style={{ marginBottom: space.md }}><OfferStrip offers={venueOffers} onPress={openVenue} /></View> : null}
        {!hasCourt ? (
          selectedCourt ? (
            <EmptyState icon={Clock} title="This court is closed" message="Choose another court to see times." />
          ) : courtRows.length ? (
            <>
              <EmptyState icon={LayoutGrid} title="Choose a court" message="Pick the court you want to play on to see its times." />
              <Button title="See courts" onPress={() => setCourtSheetOpen(true)} />
            </>
          ) : (
            <EmptyState icon={Clock} title="Closed for online booking" message="The owner has temporarily closed all courts here. Check back later or choose another turf." />
          )
        ) : !dates.length ? (
          <View style={styles.notice}>
            <Clock size={18} color={colors.warning} />
            <Text style={[type.body, { flex: 1 }]}>No online booking dates are open here right now.</Text>
          </View>
        ) : !openDates.size && !date ? (
          <View style={styles.notice}>
            <Clock size={18} color={colors.warning} />
            <Text style={[type.body, { flex: 1 }]}>Fully booked on every open day{canSwitchCourt ? '. Try another court' : ''}.</Text>
          </View>
        ) : !dayHasTimes ? (
          <View style={styles.notice}>
            <Clock size={18} color={colors.warning} />
            <Text style={[type.body, { flex: 1 }]}>No times left on this date. Try another date{canSwitchCourt ? ' or court' : ''}.</Text>
          </View>
        ) : setEntry ? (
          <FadeIn key={`${setEntry.set.id}:${date}:${view.period}`} distance={4}>
            {setView.items.length ? (
              <CourtSetTimes
                setId={setEntry.set.id}
                rows={setView.items}
                anyPicks={anyPicks}
                chosenSlotIds={chosenSlotIds}
                onAddAny={(pick) => { haptics.select(); setAnyPicks((picks) => [...picks, pick]); setError(''); }}
                onRemoveAny={(start) => { haptics.select(); setAnyPicks((picks) => {
                  const index = picks.findIndex((p) => p.courtSetId === setEntry.set.id && p.startTimeUTC === start);
                  return index < 0 ? picks : picks.filter((_, i) => i !== index);
                }); }}
                onChooseCourt={(court, slot) => { haptics.select(); setCartItems((items) => [...items, { courtId: court.id, slotId: slot.id, bookingType: 'FULL' }]); setError(''); }}
                onRemoveCourt={(slotId) => { haptics.select(); setCartItems((items) => items.filter((i) => i.slotId !== slotId)); }}
              />
            ) : <Text style={styles.periodEmpty}>{periodEmptyNote(view.label, 0)}</Text>}
          </FadeIn>
        ) : (
          <FadeIn key={`${selectedCourtId}:${date}:${view.period}`} distance={4}>
            {slotView.items.length ? (
              <View style={styles.slotGrid}>
                {slotView.items.map((slot) => {
                  const inCart = chosenSlotIds.has(slot.id);
                  const disabled = !inCart && !slotIsOpen(slot);
                  return (
                    <Pressable
                      key={slot.id}
                      onPress={() => toggleSlot(slot)}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityLabel={`${slotTimeRange(slot)}${!disabled && slot.offer ? `, ${slot.offer.label}` : ''}${inCart ? ', added' : slot.status === 'PARTIALLY_BOOKED' ? ', half court left' : ''}`}
                      accessibilityHint={inCart ? 'Removes it from your booking' : 'Adds it to your booking'}
                      accessibilityState={{ selected: inCart, disabled }}
                      style={[
                        styles.slot,
                        slot.status === 'PARTIALLY_BOOKED' && styles.slotPartial,
                        inCart && styles.slotInCart,
                        disabled && styles.slotDisabled,
                      ]}
                    >
                      <Text style={[styles.slotText, inCart && { color: colors.onAccent }]}>{slotTimeRange(slot)}</Text>
                      {!disabled ? <SlotOfferPrice offer={slot.offer} bookingType={bookingType} selected={inCart} /> : null}
                      {inCart ? <Text style={[styles.slotState, { color: colors.onAccent }]}>Added</Text>
                        : slot.status === 'PARTIALLY_BOOKED' ? <Text style={styles.slotState}>Half left</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : <Text style={styles.periodEmpty}>{periodEmptyNote(view.label, 0)}</Text>}
          </FadeIn>
        )}

        <Alert message={error} style={{ marginTop: space.md }} />
      </ScrollView>

      {hasCourt || cartCount > 0 ? (
        <BookingBar
          label={barLabel}
          value={cartCount ? rupees(payTotal) : undefined}
          was={cartCount && payTotal < cartTotal ? rupees(cartTotal) : undefined}
          onPressSummary={cartCount ? () => setCartOpen(true) : undefined}
          summaryHint="Shows the times you picked"
          action={{
            title: isPaying ? 'Starting…' : bookTitle,
            icon: CreditCard,
            onPress: handleBooking,
            disabled: isPaying || cartCount === 0,
            accessibilityLabel: cartCount ? `${bookTitle}, ${rupees(payTotal)}` : 'Book. Tap a time first',
          }}
        />
      ) : null}

      <CourtPickerSheet
        visible={courtSheetOpen}
        venueName={turf.name}
        rows={courtRows}
        isSelected={isCurrentCourt}
        onPick={pickCourt}
        onClose={() => setCourtSheetOpen(false)}
      />
      <CartSheet
        visible={cartOpen && cartCount > 0}
        lines={cartLines}
        total={payTotal}
        bookTitle={bookTitle}
        busy={isPaying}
        onBook={bookFromCart}
        onClose={() => setCartOpen(false)}
      >
        {user ? (
          <CheckoutOffers
            quote={shownQuote}
            loading={checkout.loading}
            error={checkout.error}
            code={appliedCode}
            onApplyCode={setAppliedCode}
            onRemoveCode={() => setAppliedCode('')}
          />
        ) : <OffersSignInNote />}
      </CartSheet>
      <RazorpayCheckout
        visible={Boolean(checkoutOptions)}
        options={checkoutOptions}
        onSuccess={onCheckoutSuccess}
        onDismiss={() => void cancelPending('Checkout popup closed by user', (amount) => ({ kind: 'cancelled', amount }))}
        onFailure={(description) => void cancelPending(description || 'Payment failed', (amount) => ({ kind: 'failed', amount, reason: description || undefined }))}
      />
      <BookingDetailsSheet
        visible={Boolean(successData)}
        data={successData}
        // Right after a booking is the natural moment to offer game reminders (asked once).
        onClose={() => { setSuccessData(null); void askForGameReminders(user ? bookingsResource(user.id).getState().data?.bookings : undefined, user?.id); }}
      />
      <PaymentResult
        outcome={result}
        onClose={closeResult}
        onRetry={retryPayment}
        onViewPass={viewPass}
        onCheckAgain={() => void checkAgain()}
        checking={checking}
      />
      {signInOpen ? (
        <PhoneSignInSheet
          onClose={() => setSignInOpen(false)}
          onSignedIn={() => { setSignInOpen(false); void startBooking(); }}
          // The email login returns here with the booking intact.
          onUseEmail={() => { setSignInOpen(false); router.push({ pathname: '/login', params: { returnBack: '1' } }); }}
        />
      ) : null}
    </View>
  );
}

const styles = createStyles(() => ({
  header: { paddingHorizontal: space.lg, paddingBottom: space.md, backgroundColor: colors.bg },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  venueLine: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', maxWidth: '100%' },
  courtLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  courtName: { fontFamily: fonts.display, fontSize: 22, letterSpacing: 0.3, textTransform: 'uppercase', color: colors.ink, flexShrink: 1 },
  rate: { fontFamily: fonts.display, fontSize: 22, color: colors.accent },
  controls: { paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  times: { paddingHorizontal: space.lg, paddingTop: space.md },
  notice: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: colors.warningBg },
  periodEmpty: { ...type.small, textAlign: 'center', paddingVertical: space.xl },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  slot: { width: '48.5%', paddingVertical: 13, paddingHorizontal: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center' },
  slotPartial: { borderColor: colors.warningLine, backgroundColor: colors.warningBg },
  slotInCart: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotDisabled: { opacity: 0.3 },
  slotText: { fontFamily: fonts.bodySemi, color: colors.ink, fontSize: 13.5 },
  slotState: { fontFamily: fonts.condensedBlack, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.warning, marginTop: 2 },
}));
