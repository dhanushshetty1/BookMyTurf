import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { bookingService, type PlayerBooking } from '../../services/bookingService';
import { apiErrorMessage } from '../../utils/apiError';
import { AlertCircle, CalendarDays, Clock, RefreshCw, XCircle, ChevronRight, TicketCheck, TicketPercent, Trophy } from 'lucide-react';
import { rupees } from '../../utils/money';
import LoadingScreen from '../../components/common/LoadingScreen';
import styles from './Dashboard.module.css';
import { formatTime } from '../../utils/formatTime';
import { formatDate } from '../../utils/formatDate';
import BookingDetailsModal from '../../components/booking/BookingDetailsModal/BookingDetailsModal';
import { useCancelPreview } from '../../hooks/useCancelPreview';
import { refundLine } from '../../utils/refunds';
import RescheduleModal from '../../components/booking/RescheduleModal/RescheduleModal';
import { CalledOffMoment, CancelledMoment, CheckedInMoment, GateOpenMoment, MovedMoment, RefundMoment } from '../../components/booking/moments/BookingMoments';
import { bookingRowStatus, calledOffByVenue, gateOpenBooking, gateOpenKey, isSingleTime, refundOf } from '../../utils/bookingMoments';
import { openChat } from '../../features/chat/openChat';

type ApiBooking = PlayerBooking;
type PassData = React.ComponentProps<typeof BookingDetailsModal>['bookingData'];

/** Where the website remembers which games' "Gate's open" it has shown. */
const GATE_SHOWN_KEY = 'turfarena.gateOpenShown';

const Dashboard: React.FC = () => {
  const { user, isAuthenticated } = useSelector((state: RootState) => state.auth);
  const [bookings, setBookings] = useState<ApiBooking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [bookingAction, setBookingAction] = useState<{ booking: ApiBooking; type: 'cancel' | 'reschedule' } | null>(null);
  const [isUpdatingBooking, setIsUpdatingBooking] = useState(false);
  const [bookingActionError, setBookingActionError] = useState('');
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailData, setDetailData] = useState<PassData>(null);
  const [currentTime, setCurrentTime] = useState(0);
  // A full-screen moment: checked in at the gate, rescheduled, called off by the venue, or cancelled with a refund.
  const [moment, setMoment] = useState<
    | { kind: 'checkedIn' | 'moved' | 'calledOff'; booking: ApiBooking }
    | { kind: 'cancelled' | 'refund'; booking: ApiBooking; fallback: { paid: number; refund: number } | null }
    | null
  >(null);
  // "Gate's open" shows once per game: the games it has shown, kept in this browser.
  const [gateShown, setGateShown] = useState<string[]>(() => {
    try {
      const list = JSON.parse(localStorage.getItem(GATE_SHOWN_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  });
  // The booking being rescheduled to another time.
  const [moveFor, setMoveFor] = useState<ApiBooking | null>(null);
  const actionDialogRef = useRef<HTMLDivElement>(null);
  const confirmActionRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  // How much comes back if the open booking is cancelled now (by the platform's refund steps).
  const cancelPreview = useCancelPreview(bookingAction?.booking.id ?? null);
  const refundNote = refundLine(cancelPreview);

  useEffect(() => {
    const initialTime = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    const refreshTime = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTime);
      window.clearInterval(refreshTime);
    };
  }, []);

  useEffect(() => {
    if (!bookingAction) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    confirmActionRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isUpdatingBooking) {
        setBookingAction(null);
        return;
      }
      if (event.key === 'Tab' && actionDialogRef.current) {
        const focusable = Array.from(actionDialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [bookingAction, isUpdatingBooking]);

  const loadBookings = useCallback(() => {
    bookingService.getMyBookings()
      .then(data => setBookings(data))
      .catch(err => {
        console.error(err);
        setLoadError('We could not load your bookings. Check your connection and try again.');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const fetchBookings = () => {
    setIsLoading(true);
    setLoadError('');
    loadBookings();
  };

  useEffect(() => {
    if (isAuthenticated) {
      if (user?.role === 'OWNER') {
        navigate('/owner');
      } else if (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') {
        navigate('/admin');
      } else {
        loadBookings();
      }
    }
  }, [isAuthenticated, user, navigate, loadBookings]);

  const handleCancelBooking = async (bookingId: string, isRescheduling = false) => {
    setIsUpdatingBooking(true);
    setBookingActionError('');
    try {
      await bookingService.cancelMyBooking(bookingId);
      // What comes back, from the preview, until the list catches up with the refund.
      const fallback = cancelPreview?.canCancel ? { paid: cancelPreview.paid ?? 0, refund: cancelPreview.refundAmount ?? 0 } : null;
      if (!isRescheduling && bookingAction) setMoment({ kind: 'cancelled', booking: { ...bookingAction.booking, bookingStatus: 'CANCELLED', cancelledBy: 'PLAYER' }, fallback });
      if (isRescheduling && bookingAction) {
        const turfId = bookingAction.booking.turfId || bookingAction.booking.turf?.id;
        const courtId = bookingAction.booking.courtId || bookingAction.booking.court?.id;
        setBookingAction(null);
        navigate(turfId ? `/turfs/${turfId}${courtId ? `?courtId=${encodeURIComponent(courtId)}` : ''}` : '/turfs');
      } else {
        setBookingAction(null);
        fetchBookings();
      }
    } catch (err) {
      console.error(err);
      setBookingActionError(apiErrorMessage(err, 'We could not update this booking. Please try again.'));
    } finally {
      setIsUpdatingBooking(false);
    }
  };

  // A called-off game and a cancellation with a refund open as their moment; the rest as the pass.
  const handleShowDetails = (booking: ApiBooking) => {
    if (calledOffByVenue(booking)) { setMoment({ kind: 'calledOff', booking }); return; }
    if (booking.bookingStatus === 'CANCELLED' && refundOf(booking).refund > 0) { setMoment({ kind: 'refund', booking, fallback: null }); return; }
    openPass(booking);
  };

  const openPass = (booking: ApiBooking) => {
    setDetailData({
      booking,
      turfName: booking.turf?.name || 'Turf booking',
      courtName: booking.court?.name || 'Court',
      location: booking.turf?.location,
      mapsUrl: booking.turf?.googleMapsUrl ?? undefined,
      date: booking.slot.startTimeUTC,
      timeRange: `${formatTime(booking.slot.startTimeUTC)} - ${formatTime(booking.slot.endTimeUTC)}`,
      amount: booking.totalAmount,
      bookingType: booking.bookingType,
      saved: booking.discountAmount > 0 ? { amount: booking.discountAmount, title: booking.bookingGroup?.offerTitle } : null,
    });
    setIsDetailModalOpen(true);
  };

  // A single time reschedules for free; a booking of several times is still cancelled and booked again.
  const askReschedule = (booking: ApiBooking) => {
    setBookingActionError('');
    if (isSingleTime(booking, bookings)) setMoveFor(booking);
    else setBookingAction({ booking, type: 'reschedule' });
  };

  // The moment's booking as the list has it now (a refund shows up after the cancel).
  const momentBooking = moment ? bookings.find((b) => b.id === moment.booking.id) ?? moment.booking : null;
  const openHelp = () => { setMoment(null); openChat(); };

  // Check-in has opened for the next game: say so once (nothing else open on top).
  const gateOpen = !moment && !isDetailModalOpen && !bookingAction && !moveFor && currentTime
    ? gateOpenBooking(bookings, currentTime, gateShown)
    : null;
  const gateKey = gateOpen ? gateOpenKey(gateOpen) : null;
  useEffect(() => {
    if (!gateKey) return;
    try { localStorage.setItem(GATE_SHOWN_KEY, JSON.stringify([...gateShown, gateKey].slice(-30))); } catch { /* private mode */ }
  }, [gateKey, gateShown]);
  const closeGate = () => { if (gateKey) setGateShown((list) => [...list, gateKey].slice(-30)); };

  const bookAgain = (booking: ApiBooking) => {
    setMoment(null);
    const turfId = booking.turfId || booking.turf?.id;
    const courtId = booking.courtId || booking.court?.id;
    navigate(turfId ? `/turfs/${turfId}${courtId ? `?courtId=${encodeURIComponent(courtId)}` : ''}` : '/turfs');
  };

  const inviteSquad = (booking: ApiBooking) => async () => {
    const text = `Game at ${booking.turf?.name || 'TurfArena'}, ${formatDate(booking.slot?.startTimeUTC)} ${formatTime(booking.slot?.startTimeUTC)} · ${booking.court?.name || 'Court'}${booking.bookingCode ? `. Entry pass: ${booking.bookingCode}` : ''}${booking.turf?.googleMapsUrl ? ` ${booking.turf.googleMapsUrl}` : ''}`;
    try {
      if (navigator.share) await navigator.share({ title: `Game at ${booking.turf?.name || 'TurfArena'}`, text });
      else await navigator.clipboard.writeText(text);
    } catch { /* closed the share sheet */ }
  };

  // Opened with a booking to show (the assistant's "Open booking" button): show it once the list is in.
  const openBookingId = (location.state as { openBookingId?: string } | null)?.openBookingId;
  useEffect(() => {
    if (!openBookingId || isLoading) return;
    const wanted = bookings.find((b) => b.id === openBookingId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- applies a one-time navigation request
    if (wanted) handleShowDetails(wanted);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per request to open a booking
  }, [openBookingId, isLoading, bookings]);

  if (!isAuthenticated) {
    return <Navigate to="/login" />;
  }

  const getStatusClass = (status: string) => {
    if (status === 'CONFIRMED') return styles.confirmed;
    if (status === 'CANCELLED') return styles.cancelled;
    return styles.pending;
  };

  const upcomingBookings = bookings.filter((booking) =>
    booking.bookingStatus !== 'CANCELLED' && currentTime > 0 && new Date(booking.slot?.startTimeUTC).getTime() >= currentTime
  ).length;
  const sortedBookings = [...bookings].sort((first, second) => {
    const firstStart = new Date(first.slot?.startTimeUTC).getTime();
    const secondStart = new Date(second.slot?.startTimeUTC).getTime();
    const firstCancelled = first.bookingStatus === 'CANCELLED';
    const secondCancelled = second.bookingStatus === 'CANCELLED';
    if (firstCancelled !== secondCancelled) return firstCancelled ? 1 : -1;
    const firstPast = firstStart < currentTime;
    const secondPast = secondStart < currentTime;
    if (firstPast !== secondPast) return firstPast ? 1 : -1;
    if (firstPast && secondPast) return secondStart - firstStart;
    return firstStart - secondStart;
  });

  return (
    <div className={styles.page}>
      <main className={styles.shell}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Player dashboard</p>
            <h1 className={styles.title}>Welcome back, {user?.name}</h1>
            <p className={styles.subtitle}>Track your upcoming turf sessions and manage changes from one clean place.</p>
          </div>
          <Link to="/turfs" className={`btn-primary ${styles.browseLink}`}>Book another turf</Link>
        </header>

        <section className={styles.statsGrid}>
          <div className={styles.statCard}>
            <Trophy size={20} />
            <span>Upcoming</span>
            <strong>{upcomingBookings}</strong>
          </div>
          <div className={styles.statCard}>
            <CalendarDays size={20} />
            <span>Total bookings</span>
            <strong>{bookings.length}</strong>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>Your Bookings</h2>
            <span className={styles.countBadge}>{bookings.length} total</span>
          </div>
        
          {isLoading ? (
            <div style={{ height: '300px' }}>
              <LoadingScreen fullScreen={false} message="Loading your bookings..." />
            </div>
          ) : loadError ? (
            <div className={styles.emptyState} role="alert">
              <p>{loadError}</p>
              <button type="button" className={styles.secondaryBtn} onClick={fetchBookings}>Try again</button>
            </div>
          ) : bookings.length > 0 ? (
            <ul className={styles.bookingList}>
              {sortedBookings.map(booking => (
                <li key={booking.id} className={styles.bookingItem}>
                  <div>
                    <h3 className={styles.bookingName}>
                      <Link to={`/turfs/${booking.turfId || booking.turf?.id}`} className={styles.bookingNameLink}>
                        {booking.turf?.name || 'Turf booking'}
                      </Link>
                    </h3>
                    <div className={styles.bookingMeta}>
                      <span className={styles.metaItem}>
                        <CalendarDays size={16} />
                        {formatDate(booking.slot.startTimeUTC)}
                      </span>
                      <span className={styles.metaItem}>
                        <Clock size={16} />
                        {formatTime(booking.slot.startTimeUTC)} - {formatTime(booking.slot.endTimeUTC)}
                      </span>
                      <span className={styles.metaItem}>
                        {booking.bookingType === 'HALF' ? 'Half court' : 'Full court'}
                      </span>
                      <span className={styles.metaItem}>{booking.court?.name || 'Court'}</span>
                      <span className={styles.metaItem}>
                        <TicketCheck size={16} />
                        Booking code ready
                      </span>
                      {booking.discountAmount > 0 && booking.bookingStatus !== 'CANCELLED' && (
                        <span className={`${styles.metaItem} ${styles.savedMeta}`} title={booking.bookingGroup?.offerTitle || undefined}>
                          <TicketPercent size={16} />
                          Saved {rupees(booking.discountAmount)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className={styles.bookingActions}>
                    <span className={`${styles.status} ${getStatusClass(booking.bookingStatus)}`}>
                      {bookingRowStatus(booking, currentTime > 0 && new Date(booking.slot?.endTimeUTC).getTime() > currentTime) || 'Confirmed'}
                    </span>
                    <div className={styles.iconButtons}>
                      {booking.bookingStatus !== 'CANCELLED' && currentTime > 0 && new Date(booking.slot?.startTimeUTC).getTime() >= currentTime && <>
                        <button
                          onClick={() => askReschedule(booking)}
                          className={styles.iconBtn}
                          title="Reschedule"
                          aria-label={`Reschedule ${booking.turf?.name || 'turf booking'}`}
                        >
                          <RefreshCw size={16} />
                        </button>
                        <button
                          onClick={() => { setBookingAction({ booking, type: 'cancel' }); setBookingActionError(''); }}
                          className={`${styles.iconBtn} ${styles.dangerBtn}`}
                          title="Cancel"
                          aria-label={`Cancel booking at ${booking.turf?.name || 'turf'}`}
                        >
                          <XCircle size={16} />
                        </button>
                      </>}
                      <button
                          onClick={() => handleShowDetails(booking)}
                          className={`${styles.iconBtn} ${styles.detailsBtn}`}
                          title="View Details"
                          aria-label={`View booking details for ${booking.turf?.name || 'turf booking'}`}
                        >
                          <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className={styles.emptyState}>
              <p>No bookings yet. Choose a turf and reserve your first slot.</p>
            </div>
          )}
        </section>

      {bookingAction && (
        <div className={styles.modalOverlay} onClick={() => !isUpdatingBooking && setBookingAction(null)}>
          <div ref={actionDialogRef} className={styles.modal} role="dialog" aria-modal="true" aria-busy={isUpdatingBooking} aria-labelledby="booking-action-title" onClick={(event) => event.stopPropagation()}>
             <AlertCircle size={48} className={styles.modalIcon} />
             <h2 id="booking-action-title">{bookingAction.type === 'reschedule' ? 'Reschedule booking?' : 'Cancel booking?'}</h2>
             <p>{bookingAction.type === 'reschedule'
               ? <>Your current booking at <strong>{bookingAction.booking.turf?.name || 'this turf'}</strong> will be cancelled. You can then choose a new date and time.</>
               : <>Are you sure you want to cancel your booking at <strong>{bookingAction.booking.turf?.name || 'this turf'}</strong>?</>}
             </p>
             {refundNote && <p className={cancelPreview?.canCancel ? undefined : styles.actionError}><strong>{refundNote}</strong></p>}
             {bookingActionError && <p className={styles.actionError} role="alert">{bookingActionError}</p>}
             <div className={styles.modalActions}>
               <button
                 ref={confirmActionRef}
                 type="button"
                 className="btn-primary" 
                 style={{ width: '100%' }}
                 disabled={isUpdatingBooking || cancelPreview?.canCancel === false}
                 onClick={() => handleCancelBooking(bookingAction.booking.id, bookingAction.type === 'reschedule')}
               >
                 {isUpdatingBooking ? 'Updating booking…' : bookingAction.type === 'reschedule' ? 'Cancel and pick a new slot' : 'Confirm cancellation'}
               </button>
               <button
                 type="button"
                 className={styles.secondaryBtn}
                 disabled={isUpdatingBooking}
                 onClick={() => setBookingAction(null)}
               >
                 Go Back
               </button>
             </div>
          </div>
        </div>
      )}

      {user?.role === 'OWNER' && (
        <div className="card glass" style={{ marginTop: '2rem', textAlign: 'left' }}>
          <h2>Manage Your Turfs</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '1rem' }}>Access your dedicated owner dashboard to manage properties, pricing, and availability.</p>
          <Link to="/owner" className="btn-primary" style={{ display: 'inline-block', textDecoration: 'none' }}>
            Go to Owner Panel
          </Link>
        </div>
      )}
      
      <BookingDetailsModal 
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        bookingData={detailData}
        onCheckedIn={(checkedInAt) => {
          const opened = bookings.find((b) => b.id === detailData?.booking?.id);
          setIsDetailModalOpen(false);
          if (opened) setMoment({ kind: 'checkedIn', booking: { ...opened, checkedInAt } });
          loadBookings();
        }}
      />
      {moveFor && (
        <RescheduleModal
          booking={moveFor}
          onClose={() => setMoveFor(null)}
          onMoved={(moved) => { setMoveFor(null); setMoment({ kind: 'moved', booking: moved }); loadBookings(); }}
        />
      )}
      {gateOpen && (
        <GateOpenMoment booking={gateOpen} onClose={closeGate} onShowPass={() => { closeGate(); openPass(gateOpen); }} />
      )}
      {moment?.kind === 'checkedIn' ? (
        <CheckedInMoment booking={moment.booking} onClose={() => setMoment(null)} onInvite={inviteSquad(moment.booking)} />
      ) : moment?.kind === 'moved' ? (
        <MovedMoment booking={moment.booking} onClose={() => setMoment(null)} onViewPass={() => { const b = moment.booking; setMoment(null); openPass(b); }} onInvite={inviteSquad(moment.booking)} />
      ) : moment?.kind === 'calledOff' && momentBooking ? (
        <CalledOffMoment
          booking={momentBooking}
          onClose={() => setMoment(null)}
          onBookAgain={() => bookAgain(momentBooking)}
          onHelp={openHelp}
          onTrack={() => setMoment({ kind: 'refund', booking: momentBooking, fallback: null })}
        />
      ) : moment?.kind === 'cancelled' && momentBooking ? (
        <CancelledMoment
          booking={momentBooking}
          fallback={moment.fallback}
          onClose={() => setMoment(null)}
          onBookAgain={() => bookAgain(momentBooking)}
          onTrack={() => setMoment({ kind: 'refund', booking: momentBooking, fallback: moment.fallback })}
          onHelp={openHelp}
        />
      ) : moment?.kind === 'refund' && momentBooking ? (
        <RefundMoment booking={momentBooking} fallback={moment.fallback} onClose={() => setMoment(null)} onBookAgain={() => bookAgain(momentBooking)} onHelp={openHelp} />
      ) : null}
      </main>
    </div>
  );
};

export default Dashboard;
