import React, { useCallback, useEffect, useState } from 'react';
import { venueReason } from '../../../utils/bookingMoments';
import { bookingService, type OwnerBooking } from '../../../services/bookingService';
import styles from './OwnerBookings.module.css';
import { Calendar, Eye, EyeOff, RotateCcw, Search, X, XCircle } from 'lucide-react';
import { formatTime } from '../../../utils/formatTime';
import { rupees } from '../../../utils/money';
import ConfirmationModal from '../../../components/common/ConfirmationModal/ConfirmationModal';
import { apiErrorMessage } from '../../../utils/apiError';
import { useNow } from '../../../hooks/useNow';
import {
  BOOKING_VIEWS, customerName, dayLabel, filterBookings, groupByDay, isFinished, isLive, type BookingView,
} from '../../../utils/ownerBookings';

const maskPhone = (phone?: string | null) => (phone ? `${phone.substring(0, 3)}******${phone.substring(phone.length - 1)}` : 'No phone');

const EMPTY_MESSAGES: Record<BookingView, string> = {
  UPCOMING: 'No upcoming bookings yet.',
  TODAY: 'No bookings today.',
  PAST: 'No past bookings in this range.',
  CANCELLED: 'No cancelled bookings.',
  ALL: 'No bookings yet.',
};

/** Every booking at the owner's turf, by day: look up a code or cancel. Same rules as the mobile app. */
/** Why a venue calls a game off (the app offers the same). */
const CANCEL_REASONS = ['Rain', 'Maintenance', 'Venue closed', 'Other'] as const;
type CancelReason = (typeof CANCEL_REASONS)[number];

const OwnerBookings: React.FC<{ initialSearch?: string }> = ({ initialSearch = '' }) => {
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  // Recent bookings load first; "Show older bookings" pages back from here.
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  // Opened from a gate result ("View booking"): that pass, whatever its state.
  const [view, setView] = useState<BookingView>(initialSearch ? 'ALL' : 'UPCOMING');
  const [filterDate, setFilterDate] = useState('');
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [cancelId, setCancelId] = useState<string | null>(null);
  // Why the venue is calling it off: the player sees it ("Called off · Rain").
  const [cancelReason, setCancelReason] = useState<CancelReason>('Rain');
  const [busyId, setBusyId] = useState<string | null>(null);
  const now = useNow();

  const load = useCallback(async () => {
    try {
      const page = await bookingService.getOwnerBookings();
      setBookings(page.bookings);
      setOlderCursor(page.olderCursor);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load bookings. Check your connection and try again.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load]);

  const loadOlder = async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await bookingService.getOwnerBookings(olderCursor);
      setBookings((current) => {
        const seen = new Set(current.map((b) => b.id));
        return [...current, ...page.bookings.filter((b) => !seen.has(b.id))]; // a page may repeat a game
      });
      setOlderCursor(page.olderCursor);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load older bookings. Please try again.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const cancelBooking = async (id: string) => {
    setActionError('');
    setBusyId(id);
    try {
      await bookingService.updateBookingStatus(id, 'CANCELLED', cancelReason);
      await load();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not update this booking. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const visible = filterBookings(bookings, { view, search: searchTerm, date: filterDate }, now);
  const days = groupByDay(visible, view);
  const cancelTarget = bookings.find((b) => b.id === cancelId);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Bookings</h1>
          <p className={styles.subtitle}>See who is coming, look up entry codes and cancel when needed.</p>
        </div>
        <button type="button" className={styles.iconBtn} onClick={() => { setIsLoading(true); void load(); }} aria-label="Refresh" title="Refresh">
          <RotateCcw size={16} />
        </button>
      </header>

      {error && <div className={styles.errorAlert} role="alert">{error}</div>}
      {actionError && <div className={styles.errorAlert} role="alert">{actionError}</div>}

      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="Which bookings">
          {BOOKING_VIEWS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={view === option.value}
              className={`${styles.tab} ${view === option.value ? styles.tabActive : ''}`}
              onClick={() => setView(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search by customer name or entry code"
            placeholder="Name or entry code"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className={styles.dateFilter}>
          <Calendar size={16} aria-hidden="true" />
          <input type="date" aria-label="Show one day" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
          {filterDate && (
            <button type="button" className={styles.clearDate} onClick={() => setFilterDate('')} aria-label="Clear date">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className={styles.empty}>
          <RotateCcw size={24} className="animate-spin" />
          <p>Loading bookings…</p>
        </div>
      ) : error && bookings.length === 0 ? (
        <div className={styles.empty}>
          <button type="button" className={styles.linkBtn} onClick={() => { setIsLoading(true); void load(); }}>Try again</button>
        </div>
      ) : days.length === 0 ? (
        <div className={styles.empty}>
          <Calendar size={28} />
          <p>{searchTerm || filterDate ? 'No bookings match your search.' : EMPTY_MESSAGES[view]}</p>
          {(searchTerm || filterDate) && (
            <button type="button" className={styles.linkBtn} onClick={() => { setSearchTerm(''); setFilterDate(''); }}>Clear search</button>
          )}
        </div>
      ) : (
        days.map((day) => (
          <section key={day.date} className={styles.day} aria-labelledby={`day-${day.date}`}>
            <h2 id={`day-${day.date}`} className={styles.dayTitle}>
              {dayLabel(day.date, now)}
              <span>{day.bookings.length} booking{day.bookings.length === 1 ? '' : 's'}</span>
            </h2>
            <ul className={styles.list}>
              {day.bookings.map((booking) => {
                const phone = booking.isOffline ? booking.guestPhone : booking.user?.phone;
                const revealed = revealedIds.includes(booking.id);
                const finished = isFinished(booking, now);
                const live = isLive(booking, now);
                const cancelled = booking.bookingStatus === 'CANCELLED';
                return (
                  <li key={booking.id} className={`${styles.row} ${cancelled ? styles.rowCancelled : ''} ${finished && !cancelled ? styles.rowDone : ''}`}>
                    <div className={styles.time}>
                      <strong>{formatTime(booking.slot.startTimeUTC)}</strong>
                      <span>{formatTime(booking.slot.endTimeUTC)}</span>
                    </div>

                    <div className={styles.who}>
                      <strong>{customerName(booking)}</strong>
                      <span>
                        {booking.court?.name || 'Court'}
                        {booking.bookingType === 'HALF' ? ' · Half court' : ''}
                        {booking.bookingCode ? ` · Code ${booking.bookingCode}` : ''}
                      </span>
                    </div>

                    <div className={styles.phone}>
                      <span>{revealed ? phone || 'No phone' : maskPhone(phone)}</span>
                      {phone && (
                        <button type="button" onClick={() => toggleReveal(booking.id)} className={styles.revealBtn} aria-label={`${revealed ? 'Hide' : 'Show'} customer phone`}>
                          {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      )}
                    </div>

                    <div className={styles.tags}>
                      {live && <span className={`${styles.tag} ${styles.tagLive}`}><i aria-hidden="true" /> Live</span>}
                      {cancelled && (
                        <span className={`${styles.tag} ${styles.tagCancelled}`}>
                          {booking.cancelledBy === 'VENUE' ? `Called off${venueReason(booking) ? ` · ${venueReason(booking)}` : ''}` : booking.cancelledBy === 'PLAYER' ? 'Cancelled by player' : 'Cancelled'}
                        </span>
                      )}
                      {!cancelled && booking.checkedInAt && <span className={`${styles.tag} ${styles.tagCheckedIn}`}>Checked in</span>}
                      {booking.bookingStatus === 'PENDING' && <span className={`${styles.tag} ${styles.tagPending}`}>Awaiting payment</span>}
                      {!cancelled && booking.isOffline && <span className={`${styles.tag} ${styles.tagWalkIn}`}>Walk-in</span>}
                      {/* A TurfArena offer is paid by the platform: the venue still earns the full price. */}
                      {booking.discountAmount ? (
                        <span className={`${styles.tag} ${styles.tagOffer}`}>
                          {booking.discountFundedBy === 'PLATFORM' ? 'TurfArena offer' : `Your offer −${rupees(booking.discountAmount)}`}
                        </span>
                      ) : null}
                    </div>

                    <strong className={styles.amount}>{rupees(booking.totalAmount + (booking.discountFundedBy === 'PLATFORM' ? booking.discountAmount || 0 : 0))}</strong>

                    {/* Only confirmed games still to finish can be cancelled: a finished one was played, and an unpaid
                        checkout releases itself when its hold runs out. */}
                    <div className={styles.actions}>
                      {booking.bookingStatus === 'CONFIRMED' && !finished && (
                        <button
                          type="button"
                          onClick={() => { setCancelReason('Rain'); setCancelId(booking.id); }}
                          className={`${styles.actionBtn} ${styles.cancelBtn}`}
                          disabled={busyId === booking.id}
                          title="Cancel booking"
                          aria-label={`Cancel booking ${booking.bookingCode || ''}`}
                        >
                          <XCircle size={16} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {!isLoading && olderCursor && (
        <button type="button" className={styles.olderBtn} onClick={() => void loadOlder()} disabled={loadingOlder}>
          {loadingOlder ? 'Loading…' : 'Show older bookings'}
        </button>
      )}

      <ConfirmationModal
        isOpen={Boolean(cancelId)}
        title="Cancel this booking?"
        message={`${cancelTarget?.bookingGroupId ? 'This is a multi-slot booking: all its time slots share one entry pass and payment, so they will all be cancelled together. ' : ''}This can't be undone. If the player paid online, they get a full refund to how they paid.`}
        confirmLabel="Yes, cancel booking"
        cancelLabel="No, keep it"
        onConfirm={() => {
          if (cancelId) void cancelBooking(cancelId);
          setCancelId(null);
        }}
        onCancel={() => setCancelId(null)}
      >
        <fieldset className={styles.reasons}>
          <legend>Why? The player sees this</legend>
          {CANCEL_REASONS.map((reason) => (
            <label key={reason} className={`${styles.reason} ${cancelReason === reason ? styles.reasonOn : ''}`}>
              <input type="radio" name="cancel-reason" value={reason} checked={cancelReason === reason} onChange={() => setCancelReason(reason)} />
              {reason}
            </label>
          ))}
        </fieldset>
      </ConfirmationModal>
    </div>
  );
};

export default OwnerBookings;
