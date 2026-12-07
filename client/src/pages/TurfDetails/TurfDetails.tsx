import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { 
  CheckCircle, Clock, CreditCard, ArrowLeft, Sun, Sunset, Moon,
  MapPin, Share2, Car, Bath, Coffee,
  Wifi, ShieldCheck, Check
} from 'lucide-react';
import LoadingScreen from '../../components/common/LoadingScreen';
import { turfService } from '../../services/turfService';
import { paymentService } from '../../services/paymentService';
import { CONFIG } from '../../config';
import { cssImageUrl, resolveImageUrl, venueCoverPath } from '../../utils/imageUrl';
import styles from './TurfDetails.module.css';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { formatTime } from '../../utils/formatTime';
import { formatDateLabel, toIsoDateKey } from '../../utils/formatDate';
import BookingDetailsModal from '../../components/booking/BookingDetailsModal/BookingDetailsModal';
import PaymentResult, { type PaymentBookingData, type PaymentOutcome } from '../../components/booking/PaymentResult/PaymentResult';
import { apiErrorMessage } from '../../utils/apiError';
import { courtSetDetails, groupCourts, setDates, setTimesForDate, type CourtEntry } from '../../utils/courtSets';
import CourtSetPanel, { type AnyCourtPick } from './CourtSetPanel';
import DateSlider from './DateSlider';
import CheckoutOffers from '../../components/offers/CheckoutOffers';
import VenueOffers from '../../components/offers/VenueOffers';
import OfferStrip from '../../components/offers/OfferStrip';
import { useVenueOffers } from '../../components/offers/useVenueOffers';
import SlotOfferPrice from '../../components/offers/SlotOfferPrice';
import OfferPrice from '../../components/offers/OfferPrice';
import HappyHourNote from '../../components/offers/HappyHourNote';
import { useCheckoutQuote } from '../../hooks/useCheckoutQuote';
import type { BookingOrderItem, VerifyPaymentPayload } from '../../services/paymentService';
import type { Court, CourtSet, Slot, Turf } from '../../types/venue';

/** The parts of Razorpay's checkout script this page uses. */
type RazorpayFailure = { error?: { description?: string } };
type RazorpayCheckout = { on: (event: 'payment.failed', handler: (response: RazorpayFailure) => void) => void; open: () => void };
type RazorpayOptions = {
  key: string; amount: number; currency: string; name: string; description: string; order_id: string;
  prefill?: Record<string, string>; theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (response: RazorpayResponse) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

let razorpayCheckoutPromise: Promise<boolean> | null = null;

type BookingCartItem = {
  courtId: string;
  slotId: string;
  bookingType: 'FULL' | 'HALF';
};

const loadRazorpayCheckout = () => {
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayCheckoutPromise) return razorpayCheckoutPromise;

  razorpayCheckoutPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      razorpayCheckoutPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return razorpayCheckoutPromise;
};

const getFacilityIcon = (facility: string) => {
  const f = facility.toLowerCase();
  if (f.includes('parking')) return <Car size={16} />;
  if (f.includes('washroom') || f.includes('toilet')) return <Bath size={16} />;
  if (f.includes('cafeteria') || f.includes('food')) return <Coffee size={16} />;
  if (f.includes('wifi')) return <Wifi size={16} />;
  return <CheckCircle size={16} />;
};

const getFirstDisplayDate = (court: Court, now: number) => {
  const slots = [...(court?.slots || [])].filter((slot) =>
    new Date(slot.startTimeUTC).getTime() > now && (
      slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && court.allowHalfCourtBooking)
    )
  ).sort((a, b) => {
    return new Date(a.startTimeUTC).getTime() - new Date(b.startTimeUTC).getTime();
  });
  const firstAvailable = slots.find((slot) => slot.status === 'AVAILABLE');
  const firstSlot = firstAvailable || slots[0];
  return firstSlot ? toIsoDateKey(firstSlot.startTimeUTC) : null;
};

const getTodayIsoDateInIndia = (now: number) => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(now));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const getSlotTimeRange = (slot: { startTimeUTC?: string; endTimeUTC?: string } | null | undefined) => {
  if (!slot) return '';
  const start = slot.startTimeUTC || '';
  const end = slot.endTimeUTC || '';
  return `${formatTime(start)} - ${formatTime(end)}`;
};

const getCourtImageUrl = (court: Court, turf: Turf) => {
  const image = court?.images?.[0] || venueCoverPath(turf);
  return image
    ? resolveImageUrl(image)
    : 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?q=80&w=1470&auto=format&fit=crop';
};

/** Times in order: a booking mixes "any court" picks and chosen courts, which the server returns in cart order. */
/** What checkout needs to settle a payment, from the order the server created. */
/** What the price helpers read from a court and a slot. */
type PricedCourt = Pick<Court, 'pricePerHour' | 'weekendPricePerHour' | 'allowHalfCourtBooking' | 'halfCourtPricePerHour' | 'halfCourtWeekendPricePerHour'>;
type PricedSlot = Pick<Slot, 'startTimeUTC' | 'endTimeUTC' | 'price'>;

type PaidOrder = { bookingGroupId: string; displayAmount: number; offer?: { title: string; discount: number } | null };
type RazorpayResponse = Omit<VerifyPaymentPayload, 'bookingGroupId'>;
type PaidBooking = {
  id?: string; bookingCode?: string; bookingStatus?: string; totalAmount?: number; bookingType?: 'FULL' | 'HALF';
  court?: { name?: string; type?: string }; slot?: { startTimeUTC?: string; endTimeUTC?: string };
};

const byStartTime = (a: PaidBooking, b: PaidBooking) => Date.parse(a.slot?.startTimeUTC || '') - Date.parse(b.slot?.startTimeUTC || '');

const getHourInIndia = (dateInput: string) => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hourCycle: 'h23',
}).formatToParts(new Date(dateInput)).find(part => part.type === 'hour')?.value);

const TurfDetails: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestedCourtId = searchParams.get('courtId');
  const [turf, setTurf] = useState<Turf | null>(null);
  const [isRetryingTurf, setIsRetryingTurf] = useState(false);
  const [selectedCourtId, setSelectedCourtId] = useState<string | null>(null);
  const [bookingStatus, setBookingStatus] = useState<null | 'pending' | 'success'>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<BookingCartItem[]>([]);
  const [bookingType, setBookingType] = useState<'FULL' | 'HALF'>('FULL');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [shareNotice, setShareNotice] = useState('');
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [successBookingData, setSuccessBookingData] = useState<PaymentBookingData | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentOutcome | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  // A payment the site couldn't confirm yet: kept so "Check again" can ask the server again.
  const unconfirmedPayment = useRef<{ order: PaidOrder; response: RazorpayResponse } | null>(null);
  const [courtSportFilter, setCourtSportFilter] = useState('All');
  const [currentTime, setCurrentTime] = useState(0);
  // Court sets (tennis / pickleball): the chosen set and its "any court" picks.
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const [anyPicks, setAnyPicks] = useState<AnyCourtPick[]>([]);
  // A coupon code the player applied at checkout ('' for none).
  const [appliedCode, setAppliedCode] = useState('');

  useEffect(() => {
    const initialTime = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const refreshTime = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTime);
      window.clearInterval(refreshTime);
    };
  }, []);

  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const venueOffers = useVenueOffers(turf?.id ?? id);

  const fetchTurfDetails = useCallback((isInitial = false) => {
    if (id) {
      return turfService.getTurfById(id)
        .then(data => {
          setTurf(data);
          setError('');
          if (isInitial) {
            const activeCourts = data.courts?.filter((c) => c.status === 'ACTIVE') || [];
            const bookingIntent = location.state?.bookingIntent;
            const restoredCartItems = Array.isArray(bookingIntent?.cartItems)
              ? bookingIntent.cartItems.filter((item: BookingCartItem) => activeCourts.some((court) =>
                court.id === item.courtId && court.slots?.some((slot) => slot.id === item.slotId)
              ))
              : [];
            setCartItems(restoredCartItems);
            const entries = groupCourts(activeCourts, data.courtSets);
            const setIds = new Set(entries.filter((e) => e.kind === 'set').map((e) => (e.kind === 'set' ? e.set.id : '')));
            setAnyPicks(Array.isArray(bookingIntent?.anyPicks)
              ? bookingIntent.anyPicks.filter((pick: AnyCourtPick) => setIds.has(pick.courtSetId) && Date.parse(pick.startTimeUTC) > Date.now())
              : []);
            // A court set (or a court in one) opens the set's time-first view.
            const requestedSet = entries.find((e) => e.kind === 'set' && (
              e.set.id === bookingIntent?.courtSetId || e.courts.some((c) => c.id === requestedCourtId)
            )) || (entries.length === 1 && entries[0].kind === 'set' ? entries[0] : null);
            setSelectedSetId(requestedSet && requestedSet.kind === 'set' ? requestedSet.set.id : null);
            if (requestedSet) {
              setSelectedCourtId(null);
              setSelectedDate(null);
              setSelectedSlotId(null);
              setBookingType('FULL');
              return;
            }
            const intentCourt = bookingIntent?.courtId
              ? activeCourts.find((court) => court.id === bookingIntent.courtId)
              : null;
            const requestedCourt = intentCourt || (requestedCourtId
              ? activeCourts.find((court) => court.id === requestedCourtId)
              : null);
            const selectedCourtForReturn = requestedCourt
              ? requestedCourt
              : activeCourts.length === 1
                ? activeCourts[0]
                : null;

            if (selectedCourtForReturn) {
              const intentDateHasSlots = bookingIntent?.selectedDate && selectedCourtForReturn.slots?.some((slot) =>
                toIsoDateKey(slot.startTimeUTC) === bookingIntent.selectedDate && new Date(slot.startTimeUTC).getTime() > Date.now()
              );
              const date = intentDateHasSlots ? bookingIntent.selectedDate : getFirstDisplayDate(selectedCourtForReturn, Date.now());
              setSelectedCourtId(selectedCourtForReturn.id);
              setSelectedDate(date);
              const intentSlot = bookingIntent?.selectedSlotId && selectedCourtForReturn.slots?.find((slot) =>
                slot.id === bookingIntent.selectedSlotId && toIsoDateKey(slot.startTimeUTC) === date &&
                new Date(slot.startTimeUTC).getTime() > Date.now() &&
                (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && bookingIntent.bookingType === 'HALF' && selectedCourtForReturn.allowHalfCourtBooking))
              );
              setBookingType(intentSlot?.status === 'PARTIALLY_BOOKED' || (bookingIntent?.bookingType === 'HALF' && selectedCourtForReturn.allowHalfCourtBooking) ? 'HALF' : 'FULL');
              setSelectedSlotId(intentSlot?.id || null);
            } else {
              setSelectedCourtId(null);
              setSelectedDate(null);
              setSelectedSlotId(null);
              setBookingType('FULL');
            }
          }
        })
        .catch(err => {
          console.error(err);
          setError('Failed to load turf details.');
        });
    }
    return Promise.resolve(null);
  }, [id, requestedCourtId, location.state]);

  const handleRetryTurfLoad = () => {
    setIsRetryingTurf(true);
    fetchTurfDetails(true).finally(() => setIsRetryingTurf(false));
  };

  useEffect(() => {
    fetchTurfDetails(true);
  }, [fetchTurfDetails]);

  const courts: Court[] = turf?.courts || [];
  const activeCourts = courts.filter((court) => court.status === 'ACTIVE');
  // A court set (many identical tennis / pickleball courts) is one choice, not one per court.
  const courtEntries: CourtEntry<Court>[] = groupCourts(activeCourts, turf?.courtSets);
  const entryType = (entry: CourtEntry<Court>) => (entry.kind === 'set' ? entry.set.type : entry.court.type);
  const shouldChooseCourtFirst = courtEntries.length > 1;
  const courtSportFilters = ['All', ...Array.from(new Set(courtEntries.map(entryType).filter(Boolean)))] as string[];
  const visibleEntries = courtSportFilter === 'All' ? courtEntries : courtEntries.filter((entry) => entryType(entry) === courtSportFilter);
  const selectedSetEntry = courtEntries.find((e): e is Extract<CourtEntry<Court>, { kind: 'set' }> => e.kind === 'set' && e.set.id === selectedSetId);
  const chosenSlotIds = new Set(cartItems.map((item) => item.slotId));
  const setName = (courtSetId: string) => (turf?.courtSets || []).find((set: CourtSet) => set.id === courtSetId)?.name || 'Court set';
  const hasActiveCourts = activeCourts.length > 0;
  const todayIsoDate = getTodayIsoDateInIndia(currentTime);
  const selectedCourt = courts.find((c) => c.id === selectedCourtId);
  const selectedCourtIsActive = selectedCourt?.status === 'ACTIVE';
  const isWeekendDate = (dateStr: string | null) => {
    if (!dateStr) return false;
    const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    return day === 0 || day === 6;
  };
  const getCourtRateForDate = (court: PricedCourt | undefined, dateStr: string | null) => {
    if (!court) return 0;
    if (isWeekendDate(dateStr)) {
      return court.weekendPricePerHour || court.pricePerHour || 0;
    }
    return court.pricePerHour || 0;
  };
  const getHalfCourtRateForDate = (court: PricedCourt | undefined, dateStr: string | null) => {
    if (!court?.allowHalfCourtBooking) return null;
    if (isWeekendDate(dateStr)) {
      return court.halfCourtWeekendPricePerHour || court.halfCourtPricePerHour || Math.ceil((court.weekendPricePerHour || court.pricePerHour || 0) / 2);
    }
    return court.halfCourtPricePerHour || Math.ceil((court.pricePerHour || 0) / 2);
  };
  const getBookingRateForDate = (court: PricedCourt | undefined, dateStr: string | null) => {
    return bookingType === 'HALF'
      ? getHalfCourtRateForDate(court, dateStr) || getCourtRateForDate(court, dateStr)
      : getCourtRateForDate(court, dateStr);
  };
  const getBookingAmountForSlot = (court: PricedCourt, slot: PricedSlot, type: 'FULL' | 'HALF') => {
    const durationMinutes = (new Date(slot.endTimeUTC).getTime() - new Date(slot.startTimeUTC).getTime()) / 60_000;
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return 0;
    const date = toIsoDateKey(slot.startTimeUTC);
    const storedRate = Number(slot.price);
    const fullHourlyRate = Number.isFinite(storedRate) && storedRate > 0
      ? storedRate
      : getCourtRateForDate(court, date);
    let hourlyRate = fullHourlyRate;
    if (type === 'HALF') {
      const explicitHalfRate = isWeekendDate(date)
        ? court.halfCourtWeekendPricePerHour || court.halfCourtPricePerHour
        : court.halfCourtPricePerHour;
      hourlyRate = explicitHalfRate || Math.ceil(fullHourlyRate / 2);
    }
    return Math.round(hourlyRate * durationMinutes / 60 * 100) / 100;
  };
  const isSlotBookable = (slot: Slot) => {
    if (!slot) return false;
    if (slot.status === 'AVAILABLE') return true;
    return slot.status === 'PARTIALLY_BOOKED' && selectedCourt?.allowHalfCourtBooking && bookingType === 'HALF';
  };
  const selectSlot = (slot: Slot) => {
    const cartItem = cartItems.find((item) => item.slotId === slot.id);
    if (cartItem) {
      setBookingType(cartItem.bookingType);
    } else if (slot.status === 'PARTIALLY_BOOKED' && selectedCourt?.allowHalfCourtBooking) {
      setBookingType('HALF');
    } else {
      setBookingType('FULL');
    }
    setSelectedSlotId(slot.id);
    setError('');
  };
  const activeRate = selectedCourtIsActive ? getCourtRateForDate(selectedCourt, selectedDate) : null;
  const activeHalfRate = selectedCourtIsActive ? getHalfCourtRateForDate(selectedCourt, selectedDate) : null;
  const selectedBookingRate = selectedCourtIsActive ? getBookingRateForDate(selectedCourt, selectedDate) : 0;
  const getCartItemRate = (item: BookingCartItem) => {
    const court = courts.find((candidate) => candidate.id === item.courtId);
    const slot = court?.slots?.find((candidate) => candidate.id === item.slotId);
    if (!court || !slot) return 0;
    return getBookingAmountForSlot(court, slot, item.bookingType);
  };
  const cartTotal = cartItems.reduce((total, item) => total + getCartItemRate(item), 0) + anyPicks.reduce((total, pick) => total + pick.amount, 0);
  const cartCount = cartItems.length + anyPicks.length;
  // What checkout sends: courts chosen by name, and "any court" picks.
  const orderItems: BookingOrderItem[] = [...cartItems, ...anyPicks.map(({ courtSetId, startTimeUTC }) => ({ courtSetId, startTimeUTC }))];
  const checkout = useCheckoutQuote(turf?.id, orderItems, appliedCode, isAuthenticated);
  const shownQuote = checkout.quote || checkout.lastQuote;
  const payTotal = shownQuote && !checkout.loading ? shownQuote.total : cartTotal;
  const getCartItemDetails = (item: BookingCartItem) => {
    const court = courts.find((candidate) => candidate.id === item.courtId);
    const slot = court?.slots?.find((candidate) => candidate.id === item.slotId);
    return { court, slot };
  };

  const toggleSelectedSlotInCart = () => {
    if (!selectedSlot || !selectedCourt) return;
    const existing = cartItems.find((item) => item.slotId === selectedSlot.id);
    if (existing) {
      if (existing.bookingType !== bookingType) {
        setCartItems((items) => items.map((item) => item.slotId === selectedSlot.id ? { ...item, bookingType } : item));
      } else {
        setCartItems((items) => items.filter((item) => item.slotId !== selectedSlot.id));
      }
    } else {
      setCartItems((items) => [...items, {
        courtId: selectedCourt.id,
        slotId: selectedSlot.id,
        bookingType
      }]);
    }
    setSelectedSlotId(null);
    setError('');
  };

  const toSuccessData = (group: { bookings?: PaidBooking[] } | undefined, amount: number, offer: { title: string; discount: number } | null | undefined, testPayment = false): PaymentBookingData => ({
    bookings: [...(group?.bookings || [])].sort(byStartTime).map((booking) => ({
      booking,
      courtName: booking.court?.name,
      courtType: booking.court?.type,
      date: toIsoDateKey(booking.slot?.startTimeUTC),
      timeRange: getSlotTimeRange(booking.slot),
      amount: booking.totalAmount,
      bookingType: booking.bookingType
    })),
    turfName: turf?.name,
    location: turf?.location,
    mapsUrl: turf?.googleMapsUrl ?? undefined,
    amount,
    saved: offer ? { amount: offer.discount, title: offer.title } : null,
    testPayment,
  });

  /** Show the payment result screen, and settle the list to match. */
  const showPaymentResult = (outcome: PaymentOutcome) => {
    setBookingStatus(outcome.kind === 'success' ? 'success' : null);
    if (outcome.kind === 'success' || outcome.kind === 'refunding') {
      setCartItems([]);
      setAnyPicks([]);
      setSelectedSlotId(null);
    }
    if (outcome.kind === 'success') setAppliedCode('');
    setPaymentResult(outcome);
  };

  /** Ask the server whether a payment went through: game on, refund on its way, or not known yet. */
  const settlePayment = async (order: PaidOrder, response: RazorpayResponse, note?: string): Promise<PaymentOutcome> => {
    try {
      const verified = await paymentService.verifyPayment({
        bookingGroupId: order.bookingGroupId,
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature,
      });
      unconfirmedPayment.current = null;
      if (verified.bookingGroup?.bookingStatus !== 'CONFIRMED') return { kind: 'refunding', amount: order.displayAmount };
      return { kind: 'success', data: toSuccessData(verified.bookingGroup, order.displayAmount, order.offer) };
    } catch (verifyError) {
      unconfirmedPayment.current = { order, response };
      // No response at all: the browser lost its connection.
      return { kind: 'unconfirmed', amount: order.displayAmount, offline: !(verifyError as { response?: unknown })?.response, note };
    }
  };

  const checkPaymentAgain = async () => {
    const pending = unconfirmedPayment.current;
    if (!pending) return;
    setCheckingPayment(true);
    const outcome = await settlePayment(pending.order, pending.response, 'Still not confirmed. Try again in a minute, or check Bookings later.');
    setCheckingPayment(false);
    showPaymentResult(outcome);
    fetchTurfDetails();
  };

  const closePaymentResult = useCallback(() => {
    setPaymentResult(null);
    unconfirmedPayment.current = null;
  }, []);

  const viewEntryPass = () => {
    if (paymentResult?.kind !== 'success') return;
    setSuccessBookingData(paymentResult.data);
    setPaymentResult(null);
    setIsSuccessModalOpen(true);
  };

  const handleBooking = async () => {
    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          returnTo: {
            pathname: `/turfs/${id}`,
            search: selectedCourtId ? `?courtId=${encodeURIComponent(selectedCourtId)}` : '',
            state: {
              bookingIntent: { courtId: selectedCourtId, courtSetId: selectedSetId, selectedDate, selectedSlotId, bookingType, cartItems, anyPicks },
            },
          },
        },
      });
      return;
    }
    if (!turf) return;
    if (cartCount === 0) {
      setError('Add at least one time to your booking first.');
      return;
    }

    const selectedBookings = cartItems.map((item) => {
      const court = courts.find((candidate) => candidate.id === item.courtId);
      const slot = court?.slots?.find((candidate) => candidate.id === item.slotId);
      return { item, court, slot };
    });
    if (selectedBookings.some(({ court, slot, item }) => !court || !slot || court.status !== 'ACTIVE' || (
      slot.startTimeUTC && new Date(slot.startTimeUTC).getTime() <= Date.now()
    ) || !(slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && item.bookingType === 'HALF' && court.allowHalfCourtBooking)))) {
      setCartItems((items) => items.filter((item) => {
        const court = courts.find((candidate) => candidate.id === item.courtId);
        const slot = court?.slots?.find((candidate) => candidate.id === item.slotId);
        return Boolean(court && slot && court.status === 'ACTIVE' && new Date(slot.startTimeUTC).getTime() > Date.now()
          && (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && item.bookingType === 'HALF' && court.allowHalfCourtBooking)));
      }));
      setError('One or more selected times are no longer available. Review your booking and try again.');
      if (id) turfService.getTurfById(id).then(setTurf).catch(refreshError => console.error(refreshError));
      return;
    }
    // Each "any court" time needs that many free courts left after the courts chosen by name.
    const anyWanted = anyPicks.reduce<Record<string, number>>((acc, pick) => {
      const key = `${pick.courtSetId}|${pick.startTimeUTC}`;
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    const anyFits = Object.entries(anyWanted).every(([key, wanted]) => {
      const [courtSetId, start] = key.split('|');
      const setCourts = courts.filter((court) => court.courtSetId === courtSetId);
      const row = setTimesForDate(setCourts, toIsoDateKey(start), Date.now(), chosenSlotIds).find((r) => r.start === start);
      return Boolean(row && row.free.length >= wanted);
    });
    if (!anyFits) {
      setError('Fewer courts are free now at one of your times. Review your booking and try again.');
      if (id) turfService.getTurfById(id).then(setTurf).catch(refreshError => console.error(refreshError));
      return;
    }

    setError('');
    setBookingStatus('pending');

    try {
      const order = await paymentService.createOrder({
        turfId: turf.id,
        items: orderItems,
        ...(appliedCode ? { code: appliedCode } : {}),
      });

      if (order.mockPayment) {
        showPaymentResult({ kind: 'success', data: toSuccessData(order.bookingGroup, order.displayAmount, order.offer, true) });
        fetchTurfDetails();
        return;
      }

      const checkoutLoaded = await loadRazorpayCheckout();
      const Razorpay = window.Razorpay;
      if (!checkoutLoaded || !Razorpay) {
        await paymentService.cancelPayment(order.bookingGroupId, 'Could not load the payment gateway');
        throw new Error('Could not load the payment gateway. Please check your internet connection.');
      }

      if (!order.key && !CONFIG.RAZORPAY_KEY_ID) {
        await paymentService.cancelPayment(order.bookingGroupId, 'Payment gateway is not configured');
        throw new Error('Payment gateway is not configured.');
      }

      const options = {
        key: order.key || CONFIG.RAZORPAY_KEY_ID,
        amount: order.amount,
        currency: order.currency,
        name: order.name || 'TurfArena',
        description: order.description || 'Turf booking payment',
        order_id: order.orderId,
        prefill: order.prefill,
        theme: {
          color: '#16a34a',
        },
        modal: {
          ondismiss: async () => {
            try {
              await paymentService.cancelPayment(order.bookingGroupId, 'Checkout popup closed by user');
            } catch (cancelError) {
              console.error(cancelError);
            } finally {
              showPaymentResult({ kind: 'cancelled', amount: order.displayAmount });
              fetchTurfDetails();
            }
          },
        },
        handler: async (response: RazorpayResponse) => {
          showPaymentResult(await settlePayment(order, response));
          fetchTurfDetails();
        },
      };

      const razorpay = new Razorpay(options);
      razorpay.on('payment.failed', async (response) => {
        try {
          await paymentService.cancelPayment(order.bookingGroupId, response?.error?.description || 'Payment failed');
        } catch (cancelError) {
          console.error(cancelError);
        } finally {
          showPaymentResult({ kind: 'failed', amount: order.displayAmount, reason: response?.error?.description || undefined });
          fetchTurfDetails();
        }
      });
      razorpay.open();
    } catch (err) {
      setError(apiErrorMessage(err, (err as Error | undefined)?.message || 'Failed to start payment.'));
      setBookingStatus(null);
    }
  };

  if (!id && !turf) return <main className={styles.loadErrorPage}><div className={styles.loadErrorCard} role="alert"><h1>Invalid turf link</h1><p>This link does not include a turf to open.</p><button type="button" className="btn-primary" onClick={() => navigate('/turfs')}>Browse turfs</button></div></main>;
  if ((!turf || turf.id !== id) && !error) return <LoadingScreen message="Gathering turf details..." />;
  if (error && (!turf || turf.id !== id)) return (
    <main className={styles.loadErrorPage}>
      <div className={styles.loadErrorCard} role="alert">
        <h1>We could not open this turf</h1>
        <p>{error}</p>
        <div>
        <button type="button" className="btn-primary" disabled={isRetryingTurf} onClick={handleRetryTurfLoad}>{isRetryingTurf ? 'Trying again…' : 'Try again'}</button>
          <button type="button" className={styles.backToCourtsBtn} onClick={() => navigate('/turfs')}>Browse turfs</button>
        </div>
      </div>
    </main>
  );

  if (!turf) return <LoadingScreen message="Gathering turf details..." />;

  const allSlots = selectedCourtIsActive ? selectedCourt?.slots || [] : [];
  const isSlotInFuture = (slot: Slot) => new Date(slot.startTimeUTC).getTime() > currentTime;
  const isSlotSelectable = (slot: Slot) => isSlotInFuture(slot) && (
    slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && selectedCourt?.allowHalfCourtBooking)
  );
  const slotsByDate: { [key: string]: Slot[] } = {};
  allSlots.forEach((slot) => {
    const d = toIsoDateKey(slot.startTimeUTC);
    if (!isSlotInFuture(slot)) return;
    if (!slotsByDate[d]) slotsByDate[d] = [];
    slotsByDate[d].push(slot);
  });

  const availableDates = Object.keys(slotsByDate).sort();
  const currentDateSlots = selectedDate
    ? [...(slotsByDate[selectedDate] || [])].sort((a, b) => new Date(a.startTimeUTC).getTime() - new Date(b.startTimeUTC).getTime())
    : [];

  const morningSlots = currentDateSlots.filter((s) => getHourInIndia(s.startTimeUTC) < 12);
  const afternoonSlots = currentDateSlots.filter((s) => {
    const hour = getHourInIndia(s.startTimeUTC);
    return hour >= 12 && hour < 17;
  });
  const eveningSlots = currentDateSlots.filter((s) => getHourInIndia(s.startTimeUTC) >= 17);

  const selectedSlot = allSlots.find((s) => s.id === selectedSlotId);
  const selectedSlotAmount = selectedCourtIsActive && selectedSlot
    ? getBookingAmountForSlot(selectedCourt, selectedSlot, bookingType)
    : null;


  /** The cart: courts chosen by name and "any court" picks, shared by court and court-set booking. */
  const renderCartPanel = () => (cartCount > 0 ? (
    <div className={styles.cartPanel} aria-label="Selected booking times">
      <div className={styles.cartHeader}>
        <strong>Your times ({cartCount})</strong>
        <OfferPrice before={cartTotal} after={payTotal} />
      </div>
      {anyPicks.map((pick, index) => (
        <div className={styles.cartRow} key={`${pick.courtSetId}-${pick.startTimeUTC}-${index}`}>
          <span>
            <strong>{setName(pick.courtSetId)} · Any free court</strong>
            <small>{formatDateLabel(toIsoDateKey(pick.startTimeUTC))}, {getSlotTimeRange({ startTimeUTC: pick.startTimeUTC, endTimeUTC: pick.endTimeUTC })}</small>
          </span>
          <span className={styles.cartRowActions}>
            <strong>Rs {pick.amount.toLocaleString('en-IN')}</strong>
            <button type="button" onClick={() => setAnyPicks((picks) => picks.filter((_, i) => i !== index))} aria-label={`Remove any court at ${getSlotTimeRange({ startTimeUTC: pick.startTimeUTC, endTimeUTC: pick.endTimeUTC })} from booking`}>
              Remove
            </button>
          </span>
        </div>
      ))}
      {cartItems.map((item) => {
        const { court, slot } = getCartItemDetails(item);
        if (!court || !slot) return null;
        return (
          <div className={styles.cartRow} key={item.slotId}>
            <span>
              <strong>{court.name}</strong>
              <small>{formatDateLabel(toIsoDateKey(slot.startTimeUTC))}, {getSlotTimeRange(slot)} · {item.bookingType === 'HALF' ? 'Half court' : 'Full court'}</small>
            </span>
            <span className={styles.cartRowActions}>
              <strong>Rs {getCartItemRate(item).toLocaleString('en-IN')}</strong>
              <button type="button" onClick={() => setCartItems((items) => items.filter((entry) => entry.slotId !== item.slotId))} aria-label={`Remove ${court.name} ${getSlotTimeRange(slot)} from booking`}>
                Remove
              </button>
            </span>
          </div>
        );
      })}
      {shouldChooseCourtFirst && (
        <button type="button" className={styles.addAnotherCourtBtn} onClick={() => { setSelectedCourtId(null); setSelectedSetId(null); setSelectedSlotId(null); }}>
          Add times from another court
        </button>
      )}
      <CheckoutOffers
        quote={shownQuote}
        loading={checkout.loading}
        error={checkout.error}
        code={appliedCode}
        onApplyCode={setAppliedCode}
        onRemoveCode={() => setAppliedCode('')}
        signedIn={isAuthenticated}
      />
    </div>
  ) : null);

  return (
    <div className={`${styles.container} ${selectedSlot ? styles.hasSelectedSlot : ''}`} data-theme="light">
      <div className={styles.topNav}>
        <button type="button" aria-label="Go back" onClick={() => navigate(-1)} className={styles.backBtn}>
          <ArrowLeft size={20} />
        </button>
      </div>

      <div className={styles.header}>
        <div className={styles.imagePlaceholder} style={{ 
          backgroundImage: venueCoverPath(turf) ? cssImageUrl(venueCoverPath(turf)) : 'url(https://images.unsplash.com/photo-1579952363873-27f3bade9f55?q=80&w=1470&auto=format&fit=crop)',
        }}></div>
        <div className={styles.heroOverlay}></div>
      </div>

      <div className={styles.content}>
        <div className={styles.mainInfo}>
          <div className={styles.venueHeader}>
            <div>
              <p className={styles.eyebrow}>Book your slot</p>
              <h1>{turf.name}</h1>
              <p className={styles.location}>
                <MapPin size={18} />
                {turf.location}
              </p>
              <OfferStrip offers={venueOffers} />
            </div>

            <div className={styles.headerActions}>
              {turf.googleMapsUrl && (
                <a
                  href={turf.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.actionBtn} ${styles.actionBtnGreen}`}
                >
                  <MapPin size={18} /> Get Directions
                </a>
              )}
              <button type="button" className={styles.actionBtn} onClick={async () => {
                try {
                  if (navigator.share) {
                    await navigator.share({
                      title: turf.name,
                      text: `Check out ${turf.name} on TurfArena!`,
                      url: window.location.href,
                    });
                  } else {
                    await navigator.clipboard.writeText(window.location.href);
                    setShareNotice('Link copied to clipboard.');
                  }
                } catch (shareError) {
                  if ((shareError as Error | undefined)?.name !== 'AbortError') setShareNotice('Could not share this turf. Please try again.');
                }
              }}>
                <Share2 size={18} /> Share
              </button>
            </div>
            {shareNotice && <p className={styles.shareNotice} role="status">{shareNotice}</p>}
          </div>

          <div className={styles.quickInfo}>
            <div className={styles.facilities}>
              {turf.facilities?.map((f: string, i: number) => (
                <span key={i} className={styles.tag}>
                  {getFacilityIcon(f)}
                  {f}
                </span>
              ))}
            </div>

            <div className={styles.facilityStatusBadge}>
              <span className={turf.status === 'ACTIVE' ? styles.statusActiveDot : styles.statusInactiveDot}></span>
              {turf.status === 'ACTIVE' ? 'Open for booking' : `Status: ${turf.status}`}
            </div>
          </div>

          <VenueOffers offers={venueOffers} />

          <div className={styles.description}>
            <h2>About this turf</h2>
            <p className={styles.addressText}>{turf.address || 'Premium facility with top-notch amenities.'}</p>
          </div>

          {shouldChooseCourtFirst && !selectedCourtId && !selectedSetEntry && (
          <section className={styles.courtSelector}>
             <div className={styles.courtSelectorTop}>
               <div>
                 <p className={styles.eyebrow}>Choose court</p>
                 <h2>Courts at {turf.name}</h2>
                 <p>Choose a court to view available dates and slots.</p>
               </div>
               <div className={styles.courtSummaryPill}>
                 <strong>{activeCourts.length}</strong>
                 <span>active courts</span>
               </div>
             </div>
             {courtSportFilters.length > 2 && (
               <div className={styles.courtTabs} aria-label="Filter courts by sport">
                 {courtSportFilters.map((sport) => (
                   <button
                     key={sport}
                     type="button"
                   aria-pressed={courtSportFilter === sport}
                     className={courtSportFilter === sport ? styles.courtTabActive : ''}
                     onClick={() => setCourtSportFilter(sport)}
                   >
                     {sport}
                   </button>
                 ))}
               </div>
             )}
             <div className={styles.courtList}>
                {visibleEntries.length > 0 ? visibleEntries.map((entry) => {
                  if (entry.kind === 'set') {
                    const openCount = entry.courts.filter((c) => c.status === 'ACTIVE').length;
                    const freeSlots = entry.courts.reduce((total: number, c) => total + (c.slots || []).filter((slot) =>
                      slot.status === 'AVAILABLE' && new Date(slot.startTimeUTC).getTime() > currentTime).length, 0);
                    const setRate = getCourtRateForDate(entry.courts[0], setDates(entry.courts, currentTime)[0] || todayIsoDate);
                    return (
                      <button
                        type="button"
                        key={entry.key}
                        className={styles.courtOption}
                        onClick={() => {
                          setSelectedSetId(entry.set.id);
                          setSelectedCourtId(null);
                          setSelectedSlotId(null);
                          setError('');
                        }}
                      >
                        <span className={styles.setCardTile} aria-hidden="true">
                          <strong>{openCount}</strong>
                          <small>court{openCount === 1 ? '' : 's'}</small>
                        </span>
                        <span className={styles.courtCardBody}>
                          <span className={styles.courtChipRow}>
                            <span className={styles.courtTypeChip}>{entry.set.type}</span>
                          </span>
                          <span className={styles.courtCardTitle}>{entry.set.name}</span>
                          <span className={styles.courtCardPricing}>
                            <span>
                              <small>Per court</small>
                              <strong>Rs. {Number(setRate).toLocaleString('en-IN')}/hr</strong>
                            </span>
                          </span>
                          <span className={styles.courtCardLocation}>
                            <MapPin size={18} />
                            {courtSetDetails(entry.set)}
                          </span>
                          <span className={styles.courtCardMeta}>
                            <span>
                              <Clock size={17} />
                              {freeSlots} court-hours open
                            </span>
                            <span>
                              <ShieldCheck size={17} />
                              Any free court
                            </span>
                          </span>
                          <span className={styles.courtCardCta}>Book Now</span>
                        </span>
                      </button>
                    );
                  }
                  const court = entry.court;
                  const availableSlotCount = court.slots?.filter((slot) =>
                    (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && court.allowHalfCourtBooking)) &&
                    new Date(slot.startTimeUTC).getTime() > currentTime
                  ).length || 0;
                  const isSelected = selectedCourtId === court.id;
                  const pricingDate = getFirstDisplayDate(court, currentTime) || todayIsoDate;
                  const courtFullRate = getCourtRateForDate(court, pricingDate);
                  const courtHalfRate = getHalfCourtRateForDate(court, pricingDate);
                  return (
                  <button
                    type="button"
                    key={court.id} 
                    className={`${styles.courtOption} ${isSelected ? styles.courtOptionSelected : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedCourtId(court.id);
                      setSelectedSlotId(null);
                      setBookingType('FULL');
                      setSelectedDate(getFirstDisplayDate(court, currentTime));
                      setError('');
                    }}
                  >
                    <span
                      className={styles.courtCardImage}
                      style={{ backgroundImage: `url(${getCourtImageUrl(court, turf)})` }}
                    />
                    <span className={styles.courtCardBody}>
                      <span className={styles.courtChipRow}>
                        <span className={styles.courtTypeChip}>{court.type}</span>
                      </span>
                      <span className={styles.courtCardTitle}>{court.name}</span>
                      <span className={styles.courtCardPricing}>
                        <span>
                          <small>Full court</small>
                          <strong>Rs. {Number(courtFullRate).toLocaleString('en-IN')}/hr</strong>
                        </span>
                        {courtHalfRate !== null && (
                          <span>
                            <small>Half court</small>
                            <strong>Rs. {Number(courtHalfRate).toLocaleString('en-IN')}/hr</strong>
                          </span>
                        )}
                      </span>
                      <span className={styles.courtCardLocation}>
                        <MapPin size={18} />
                        {turf.location}
                      </span>
                      <span className={styles.courtCardMeta}>
                        <span>
                          <Clock size={17} />
                          {availableSlotCount} slots
                        </span>
                        <span>
                          <ShieldCheck size={17} />
                          Online booking
                        </span>
                      </span>
                      <span className={styles.courtCardCta}>Book Now</span>
                    </span>
                  </button>
                );
                }) : (
                  <div className={styles.closedNotice}>
                    <h3>No courts listed yet</h3>
                    <p>This turf has not added courts for online booking.</p>
                  </div>
                )}
             </div>
          </section>
          )}

          {!hasActiveCourts ? (
            <section className={`${styles.bookingCard} ${styles.closedPanel}`}>
              <div className={styles.closedPanelIcon}>
                <Clock size={28} />
              </div>
              <h2>Sorry, we are closed for online booking right now.</h2>
              <p>The owner has temporarily closed all courts at this turf. Please check back later or choose another turf.</p>
            </section>
          ) : selectedSetEntry ? (
          <section className={styles.bookingCard}>
            {shouldChooseCourtFirst && (
              <button
                type="button"
                className={styles.backToCourtsBtn}
                onClick={() => {
                  if (requestedCourtId) {
                    navigate('/turfs');
                    return;
                  }
                  setSelectedSetId(null);
                }}
              >
                <ArrowLeft size={18} />
                Back
              </button>
            )}
            <CourtSetPanel
              key={selectedSetEntry.set.id}
              set={selectedSetEntry.set}
              courts={selectedSetEntry.courts}
              now={currentTime}
              rateForDate={getCourtRateForDate}
              amountForSlot={(court, slot) => getBookingAmountForSlot(court, slot, 'FULL')}
              anyPicks={anyPicks}
              chosenSlotIds={chosenSlotIds}
              onAddAny={(pick) => { setAnyPicks((picks) => [...picks, pick]); setError(''); }}
              onRemoveAny={(start) => setAnyPicks((picks) => {
                const index = picks.findIndex((p) => p.courtSetId === selectedSetEntry.set.id && p.startTimeUTC === start);
                return index < 0 ? picks : picks.filter((_, i) => i !== index);
              })}
              onChooseCourt={(court, slot) => { setCartItems((items) => [...items, { courtId: court.id, slotId: slot.id, bookingType: 'FULL' }]); setError(''); }}
              onRemoveCourt={(slotId) => setCartItems((items) => items.filter((item) => item.slotId !== slotId))}
            />
            {renderCartPanel()}
            {error && <p className={styles.errorMessage}>{error}</p>}
            {bookingStatus === 'pending' && <div className={styles.statusBox}><Clock className={styles.spinning} /><p>Processing...</p></div>}
          </section>
          ) : shouldChooseCourtFirst && !selectedCourtId ? null : !selectedCourtIsActive ? (
            <section className={`${styles.bookingCard} ${styles.closedPanel}`}>
              <div className={styles.closedPanelIcon}>
                <Clock size={28} />
              </div>
              <h2>This court is currently closed.</h2>
              <p>Select an active court above to view dates and book a slot.</p>
            </section>
          ) : (
          <section className={styles.bookingCard}>
            {shouldChooseCourtFirst && (
              <button
                type="button"
                className={styles.backToCourtsBtn}
                onClick={() => {
                  if (requestedCourtId) {
                    navigate('/turfs');
                    return;
                  }
                  setSelectedCourtId(null);
                  setSelectedSlotId(null);
                  setBookingType('FULL');
                  setSelectedDate(null);
                }}
              >
                <ArrowLeft size={18} />
                Back
              </button>
            )}
            <div className={styles.price}>
              <span className={styles.amount}>Rs {selectedSlot ? selectedSlotAmount : selectedBookingRate || activeRate || selectedCourt.pricePerHour}</span>
              <span className={styles.priceLabel}>{selectedSlot ? 'for selected time' : '/ hour'}</span>
              {selectedCourt?.allowHalfCourtBooking && (
                <div className={styles.bookingTypeToggle} aria-label="Choose full court or half court">
                  <button
                    type="button"
                    aria-pressed={bookingType === 'FULL'}
                    className={bookingType === 'FULL' ? styles.bookingTypeActive : ''}
                    onClick={() => {
                      setBookingType('FULL');
                      if (selectedSlot?.status === 'PARTIALLY_BOOKED') setSelectedSlotId(null);
                      setError('');
                    }}
                  >
                    Full court
                    <small>Rs {activeRate}</small>
                  </button>
                  <button
                    type="button"
                    aria-pressed={bookingType === 'HALF'}
                    className={bookingType === 'HALF' ? styles.bookingTypeActive : ''}
                    onClick={() => { setBookingType('HALF'); setError(''); }}
                  >
                    Half court
                    <small>Rs {activeHalfRate}</small>
                  </button>
                </div>
              )}
              <div className={styles.selectedCourtName}>
                {selectedCourt?.name}
              </div>
            </div>

            {renderCartPanel()}

            <div className={styles.slots}>
              <DateSlider
                dates={availableDates}
                selected={selectedDate}
                onSelect={(date) => {
                  setSelectedDate(date);
                  setSelectedSlotId(null);
                }}
                emptyText="No online booking dates are open for this court right now."
              />

              <h3>Available Slots</h3>
              <p className={styles.slotSelectionHint}>Choose a time, then add it to your booking. You can select multiple times.</p>
              <HappyHourNote slots={currentDateSlots.filter(isSlotSelectable)} />
              {currentDateSlots.length > 0 ? (
                <>
                  {morningSlots.length > 0 && (
                    <div className={styles.timeGroup}>
                      <div className={styles.timeGroupTitle}><Sun size={16} /> Morning</div>
                      <div className={styles.slotGrid}>
                        {morningSlots.map(slot => (
                          <button 
                            key={slot.id} 
                            aria-pressed={selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id)}
                            className={`${styles.slotBtn} ${selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id) ? styles.selected : ''} ${slot.status === 'PARTIALLY_BOOKED' ? styles.partialSlot : ''} ${!isSlotSelectable(slot) ? styles.unavailable : ''}`}
                            onClick={() => selectSlot(slot)}
                            disabled={!isSlotBookable(slot) || !isSlotInFuture(slot)}
                          >
                            <span className={styles.slotTime}>{getSlotTimeRange(slot)}</span>
                            {isSlotBookable(slot) && isSlotInFuture(slot) && <SlotOfferPrice offer={slot.offer} bookingType={bookingType} />}
                            {slot.status === 'PARTIALLY_BOOKED' && <span className={styles.slotState}>Half booked</span>}
                            {cartItems.some((item) => item.slotId === slot.id) && <span className={styles.slotState}>Added</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {afternoonSlots.length > 0 && (
                    <div className={styles.timeGroup}>
                      <div className={styles.timeGroupTitle}><Sunset size={16} /> Afternoon</div>
                      <div className={styles.slotGrid}>
                        {afternoonSlots.map(slot => (
                          <button 
                            key={slot.id} 
                            aria-pressed={selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id)}
                            className={`${styles.slotBtn} ${selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id) ? styles.selected : ''} ${slot.status === 'PARTIALLY_BOOKED' ? styles.partialSlot : ''} ${!isSlotSelectable(slot) ? styles.unavailable : ''}`}
                            onClick={() => selectSlot(slot)}
                            disabled={!isSlotBookable(slot) || !isSlotInFuture(slot)}
                          >
                            <span className={styles.slotTime}>{getSlotTimeRange(slot)}</span>
                            {isSlotBookable(slot) && isSlotInFuture(slot) && <SlotOfferPrice offer={slot.offer} bookingType={bookingType} />}
                            {slot.status === 'PARTIALLY_BOOKED' && <span className={styles.slotState}>Half booked</span>}
                            {cartItems.some((item) => item.slotId === slot.id) && <span className={styles.slotState}>Added</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {eveningSlots.length > 0 && (
                    <div className={styles.timeGroup}>
                      <div className={styles.timeGroupTitle}><Moon size={16} /> Evening</div>
                      <div className={styles.slotGrid}>
                        {eveningSlots.map(slot => (
                          <button 
                            key={slot.id} 
                            aria-pressed={selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id)}
                            className={`${styles.slotBtn} ${selectedSlotId === slot.id || cartItems.some((item) => item.slotId === slot.id) ? styles.selected : ''} ${slot.status === 'PARTIALLY_BOOKED' ? styles.partialSlot : ''} ${!isSlotSelectable(slot) ? styles.unavailable : ''}`}
                            onClick={() => selectSlot(slot)}
                            disabled={!isSlotBookable(slot) || !isSlotInFuture(slot)}
                          >
                            <span className={styles.slotTime}>{getSlotTimeRange(slot)}</span>
                            {isSlotBookable(slot) && isSlotInFuture(slot) && <SlotOfferPrice offer={slot.offer} bookingType={bookingType} />}
                            {slot.status === 'PARTIALLY_BOOKED' && <span className={styles.slotState}>Half booked</span>}
                            {cartItems.some((item) => item.slotId === slot.id) && <span className={styles.slotState}>Added</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.noSlotsNotice}>
                  <Clock size={20} />
                  <div>
                    <strong>Sorry, this court is closed for online booking right now.</strong>
                    <p>No slots are available for the selected date. Please check another court or try again later.</p>
                  </div>
                </div>
              )}
            </div>

            {selectedSlot && (
              <div className={styles.bookingSummary}>
                <div className={styles.summaryLine}>
                  <Check size={16} className={styles.emeraldText} />
                  <span>{bookingType === 'HALF' ? 'Half court' : 'Full court'} total for this time: <strong>Rs {selectedSlotAmount}</strong></span>
                </div>
                <p className={styles.timeLabel}>{getSlotTimeRange(selectedSlot)}</p>
                <button type="button" className={styles.addSlotBtn} onClick={toggleSelectedSlotInCart}>
                  {(() => {
                    const existing = cartItems.find((item) => item.slotId === selectedSlot.id);
                    if (!existing) return 'Add this time to booking';
                    return existing.bookingType === bookingType ? 'Remove this time' : 'Update booking type';
                  })()}
                </button>
              </div>
            )}

            {error && <p className={styles.errorMessage}>{error}</p>}


            {bookingStatus === 'pending' && <div className={styles.statusBox}><Clock className={styles.spinning} /><p>Processing...</p></div>}

          </section>
          )}
        </div>
      </div>

      {cartCount > 0 && (
        <div className={styles.stickyFooter} role="region" aria-label="Selected booking and payment">
          <div className={styles.footerInfo}>
            <div className={styles.footerSelection}>
              <strong>{cartCount} time{cartCount === 1 ? '' : 's'} selected</strong>
            </div>
            <div className={styles.footerTotal}>
              Total amount:{' '}
              <OfferPrice before={cartTotal} after={payTotal} className={styles.footerPrice} />
            </div>
          </div>
          <button
            type="button"
            className={`btn-primary ${styles.payButton}`}
            disabled={bookingStatus === 'pending'}
            onClick={handleBooking}
          >
            <CreditCard size={20} />
            {isAuthenticated ? `PAY & BOOK ${cartCount} TIME${cartCount === 1 ? '' : 'S'}` : 'LOGIN TO BOOK'}
          </button>
        </div>
      )}
      <PaymentResult
        outcome={paymentResult}
        onClose={closePaymentResult}
        // Failed or cancelled: the times are still in the list, so pay for them again.
        onRetry={() => { setPaymentResult(null); void handleBooking(); }}
        onViewPass={viewEntryPass}
        onCheckAgain={() => void checkPaymentAgain()}
        checking={checkingPayment}
      />
      <BookingDetailsModal 
        isOpen={isSuccessModalOpen}
        onClose={() => setIsSuccessModalOpen(false)}
        bookingData={successBookingData}
      />
    </div>
  );
};

export default TurfDetails;
