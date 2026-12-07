import { Share } from 'react-native';
import { calendarSpan, inviteMessage } from '../../utils/bookings';
import { formatDayLabel, slotTimeRange, toIsoDateKey } from '../../utils/format';
import { addToCalendar } from './addToCalendar';
import type { BookingDetailsData } from './BookingDetailsSheet';

/** One booking from the list as the booking pop-up shows it. */
export const passDetails = (booking: any): BookingDetailsData => ({
  booking,
  turfName: booking.turf?.name || 'Turf booking',
  courtName: booking.court?.name || 'Court',
  location: booking.turf?.location,
  mapsUrl: booking.turf?.googleMapsUrl,
  date: booking.slot?.startTimeUTC,
  timeRange: slotTimeRange(booking.slot),
  amount: booking.totalAmount,
  bookingType: booking.bookingType,
  saved: booking.discountAmount > 0 ? { amount: booking.discountAmount, title: booking.bookingGroup?.offerTitle } : null,
});

/**
 * What a booking's pop-up and the payment result screen both need: its entry pass code(s),
 * an invite to share, and (for a confirmed game still to come) an "add to calendar".
 */
export function bookingActions(data: BookingDetailsData, now: number) {
  const bookings = data.bookings || [];
  const isMulti = bookings.length > 1;
  const primaryBooking = bookings[0]?.booking || data.booking;
  const primary = bookings[0] || data;
  const singleCode = primaryBooking?.bookingCode || (primaryBooking?.id ? String(primaryBooking.id).slice(-8).toUpperCase() : 'BOOKED');
  // A multi-slot booking shares one entry pass; older bookings may still carry one code per slot.
  const codes = isMulti ? [...new Set(bookings.map((b) => b.booking?.bookingCode || 'BOOKED'))] : [singleCode];
  const sharedPass = codes.length === 1;
  const status: string = primaryBooking?.bookingStatus || 'CONFIRMED';
  const isConfirmed = status === 'CONFIRMED';
  const bookingType = primary.bookingType || data.bookingType;
  const courtLabel = (item: { courtName?: string; courtType?: string }) => item.courtName || item.courtType || data.courtName || data.courtType || 'Court';

  const invite = () => Share.share({
    title: `Game at ${data.turfName || 'TurfArena'}`,
    message: inviteMessage({
      venue: data.turfName || 'the turf',
      location: data.location,
      mapsUrl: data.mapsUrl,
      times: (isMulti ? bookings : [primary]).map((item) => ({
        day: formatDayLabel(item.date), time: item.timeRange, court: courtLabel(item), half: item.bookingType === 'HALF',
      })),
      // Only a confirmed booking's pass gets people in.
      pass: isConfirmed && sharedPass ? codes[0] : null,
    }),
  }).catch(() => undefined);

  // Add to calendar: a confirmed game still to come.
  const span = isConfirmed ? calendarSpan((isMulti ? bookings.map((b) => b.booking?.slot) : [primaryBooking?.slot]).filter(Boolean), toIsoDateKey) : null;
  const calendar = span && span.start.getTime() > now ? () => {
    const court = isMulti ? `${bookings.length} slots` : `${courtLabel(primary)}${bookingType === 'HALF' ? ' · Half court' : ''}`;
    void addToCalendar({
      title: `Game at ${data.turfName || 'the turf'}`,
      start: span.start,
      end: span.end,
      location: data.location,
      notes: [court, sharedPass ? `Entry pass: ${codes[0]}` : '', data.mapsUrl || ''].filter(Boolean).join('\n'),
    });
  } : null;

  return { bookings, isMulti, primary, primaryBooking, codes, sharedPass, status, isConfirmed, bookingType, courtLabel, invite, addToCalendar: calendar };
}
