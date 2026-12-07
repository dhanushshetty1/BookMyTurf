import React, { useCallback, useEffect, useRef, useState } from 'react';
import { 
  Calendar, CheckCircle2, Clock3, IndianRupee, MapPin, 
  Share2, Trophy, Users, X, ExternalLink
} from 'lucide-react';
import styles from './BookingDetailsModal.module.css';
import SavedLine from '../../offers/SavedLine';
import { formatDate } from '../../../utils/formatDate';
import { formatTime } from '../../../utils/formatTime';
import { QRCodeSVG } from 'qrcode.react';
import { checkInOpen, entryQrValue, refundOf, venueReason, type MomentBooking } from '../../../utils/bookingMoments';
import { useCheckInWatch } from '../../../hooks/useCheckInWatch';

/** The booking behind a pass: enough to show its code, status and refund. */
export type PassBooking = MomentBooking & { id?: string; bookingCode?: string | null };

interface BookingDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookingData: {
    booking?: PassBooking;
    bookings?: Array<{
      booking?: PassBooking;
      courtName?: string;
      courtType?: string;
      date?: string;
      timeRange?: string;
      amount?: number;
      bookingType?: 'FULL' | 'HALF';
    }>;
    turfName?: string;
    courtName?: string;
    courtType?: string;
    location?: string;
    mapsUrl?: string;
    date?: string;
    timeRange?: string;
    amount?: number;
    bookingType?: 'FULL' | 'HALF';
    testPayment?: boolean;
    /** What an offer took off ("You saved Rs 200 · Weekday mornings"). */
    saved?: { amount: number; title?: string | null } | null;
  } | null;
  /** The venue checked this pass in while it was open (the page shows "You're in"). */
  onCheckedIn?: (checkedInAt: string) => void;
}

const BookingDetailsModal: React.FC<BookingDetailsModalProps> = ({ isOpen, onClose, bookingData, onCheckedIn }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [shareNotice, setShareNotice] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const watched = bookingData ? bookingData.bookings?.[0]?.booking || bookingData.booking : null;
  // Around game time an open pass listens for the venue scanning it.
  const watching = Boolean(isOpen && onCheckedIn && watched && !watched.checkedInAt && checkInOpen(watched, now));
  useCheckInWatch(watched?.id, watching, (at) => onCheckedIn?.(at));
  useEffect(() => {
    if (!isOpen) return undefined;
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, [isOpen]);
  const handleClose = useCallback(() => {
    setShareNotice('');
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
        return;
      }
      if (event.key === 'Tab' && modalRef.current) {
        const focusable = Array.from(modalRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ));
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
  }, [isOpen, handleClose]);

  if (!isOpen || !bookingData) return null;

  const details = bookingData;
  const bookings = details.bookings || [];
  const isMultiBooking = bookings.length > 1;
  const primaryBooking = bookings[0]?.booking || details.booking;
  const primaryDetails = bookings[0] || details;
  // A multi-slot booking shares one entry pass; older bookings may still carry one code per slot.
  const passCodes = isMultiBooking
    ? [...new Set(bookings.map((item) => item.booking?.bookingCode || 'BOOKED'))]
    : [primaryBooking?.bookingCode || (primaryBooking?.id ? String(primaryBooking.id).slice(-8).toUpperCase() : 'BOOKED')];
  const sharedPass = passCodes.length === 1;
  const bookingCode = sharedPass ? passCodes[0] : `${bookings.length} bookings`;
  const bookingStatus = primaryBooking?.bookingStatus || 'CONFIRMED';
  const isCancelled = bookingStatus === 'CANCELLED';
  const isConfirmed = bookingStatus === 'CONFIRMED';
  const record: PassBooking = primaryBooking || {};
  const refund = isCancelled ? refundOf(record) : null;

  const handleShare = async () => {
    const text = `Booking confirmed at ${details.turfName || 'TurfArena'}${details.timeRange ? ` for ${details.timeRange}` : ''}.`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: 'TurfArena booking confirmed',
          text,
          url: window.location.origin + '/dashboard',
        });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareNotice('Booking details copied to clipboard.');
    } catch (error) {
      if ((error as Error | undefined)?.name !== 'AbortError') setShareNotice('Could not share booking details. Please try again.');
    }
  };

  return (
    <div className={styles.modalOverlay} role="presentation" onClick={handleClose}>
      <div ref={modalRef} className={styles.modalContent} role="dialog" aria-modal="true" aria-labelledby="booking-details-title" onClick={e => e.stopPropagation()}>
        <button ref={closeButtonRef} type="button" className={styles.closeBtn} aria-label="Close booking details" onClick={handleClose}>
          <X size={20} />
        </button>

        <section className={styles.confirmation}>
          <div className={styles.successMark} aria-hidden="true">
            <svg width="64" height="64" viewBox="0 0 88 88">
              <circle className={styles.successCircle} cx="44" cy="44" r="34" />
              <path className={styles.successCheck} d="M30 45.5 40 55 59 34" />
            </svg>
          </div>

          <p className={styles.eyebrow}>Booking Details</p>
          <h2 id="booking-details-title" className={styles.title}>{isCancelled ? (record.cancelledBy === 'VENUE' ? 'Called off' : 'Booking cancelled') : isConfirmed ? 'Booking details' : 'Payment pending'}</h2>
          {isCancelled && (
            <p className={styles.statusNote}>
              {record.cancelledBy === 'VENUE'
                ? `The venue called off this game${venueReason(record) ? ` (${venueReason(record)})` : ''}. You get a full refund.`
                : record.cancelledBy === 'PLAYER' ? 'You cancelled this booking.' : 'This booking was cancelled.'}
              {refund && refund.refund > 0 ? ` Refund Rs ${refund.refund.toLocaleString('en-IN')}: ${refund.state === 'refunded' ? 'refunded' : refund.state === 'delayed' ? 'delayed, our team is checking it' : 'on its way'}.` : ''}
            </p>
          )}
          {record.rescheduleCount && record.movedFromStartUTC ? (
            <p className={styles.statusNote}>Moved from {formatDate(record.movedFromStartUTC)}, {formatTime(record.movedFromStartUTC)}{record.movedFromCourtName ? ` · ${record.movedFromCourtName}` : ''}</p>
          ) : null}
          
          <div className={styles.ticket}>
            <div className={styles.ticketHeader}>
              <div>
                <span className={styles.ticketLabel}>Booking Code</span>
                <strong>{bookingCode}</strong>
              </div>
              <span className={`${styles.statusPill} ${isCancelled ? styles.cancelledStatus : bookingStatus === 'PENDING' ? styles.pendingStatus : ''}`}>
                {!isCancelled && <CheckCircle2 size={14} />}
                {bookingStatus.replaceAll('_', ' ')}
              </span>
            </div>

            <div className={styles.detailGrid}>
              <div className={styles.detailItem}>
                <Trophy size={16} />
                <div className={styles.detailText}>
                  <span>Venue</span>
                  <strong>{details.turfName || 'Your turf'}</strong>
                </div>
              </div>
              {!isMultiBooking && <div className={styles.detailItem}>
                <Users size={16} />
                <div className={styles.detailText}>
                  <span>Court</span>
                  <strong>{primaryDetails.courtName || primaryDetails.courtType || details.courtName || details.courtType || 'Selected court'}{(primaryDetails.bookingType || details.bookingType) === 'HALF' ? ' - Half court' : ''}</strong>
                </div>
              </div>}
              {!isMultiBooking && <div className={styles.detailItem}>
                <Calendar size={16} />
                <div className={styles.detailText}>
                  <span>Date</span>
                  <strong>{formatDate(primaryDetails.date) || 'Confirmed date'}</strong>
                </div>
              </div>}
              {isMultiBooking && <div className={styles.multiBookingList}>
                <strong>{bookings.length} selected times</strong>
                {bookings.map((item, index) => (
                  <div className={styles.multiBookingItem} key={item.booking?.id || index}>
                    <span>
                      <b>{item.courtName || item.courtType || 'Court'}{item.bookingType === 'HALF' ? ' · Half court' : ''}</b>
                      <small>{formatDate(item.date) || 'Date'} · {item.timeRange || 'Time'}</small>
                      {!sharedPass && item.booking?.bookingCode && <small>Code: {item.booking.bookingCode}</small>}
                    </span>
                    <b>Rs {Number(item.amount || 0).toLocaleString('en-IN')}</b>
                  </div>
                ))}
              </div>}
              {!isMultiBooking && <div className={styles.detailItem}>
                <Clock3 size={16} />
                <div className={styles.detailText}>
                  <span>Time</span>
                  <strong>{primaryDetails.timeRange || details.timeRange || 'Selected slot'}</strong>
                </div>
              </div>}
              <div className={styles.detailItem}>
                <MapPin size={16} />
                <div className={styles.detailText}>
                  <span>Location</span>
                  <strong>{details.location || 'Venue location'}</strong>
                </div>
              </div>
              <div className={styles.detailItem}>
                <IndianRupee size={16} />
                <div className={styles.detailText}>
                  <span>Amount</span>
                  <strong>{details.amount != null ? `Rs ${Number(details.amount).toLocaleString('en-IN')}` : 'Paid online'}</strong>
                  <SavedLine amount={details.saved?.amount} title={details.saved?.title} className={styles.savedRow} />
                </div>
              </div>
              {details.testPayment && (
                <p className={styles.testPaymentNotice}>
                  Test mode: this booking was confirmed without collecting payment.
                </p>
              )}
            </div>
          </div>

          {isConfirmed && <div className={styles.entryCard}>
            {/* The QR sits on white so gate scanners can read it. */}
            {sharedPass && bookingCode !== 'BOOKED' && (
              <div className={styles.qr} role="img" aria-label={`Entry pass QR code for ${bookingCode}`}>
                <QRCodeSVG value={entryQrValue(bookingCode)} size={164} bgColor="#FFFFFF" fgColor="#06140E" marginSize={1} />
              </div>
            )}
            {!sharedPass ? <div className={styles.passCodeList}>
              {passCodes.map((code) => <span key={code}>{code}</span>)}
            </div> : <div className={styles.passCode} aria-label={`Booking code ${bookingCode}`}>{bookingCode}</div>}
            <div>
              <h3>{sharedPass ? 'Entry pass' : 'Entry passes'}</h3>
              <p>{record.checkedInAt
                ? `Checked in at ${formatTime(record.checkedInAt)}.`
                : sharedPass
                  ? `Show this QR or code at the gate when you arrive${isMultiBooking ? `. It covers all ${bookings.length} slots` : ''}.`
                  : 'Show each booking code at the venue when you arrive.'}</p>
            </div>
          </div>}

          <div className={styles.actions}>
            {details.mapsUrl && (
              <a href={details.mapsUrl} target="_blank" rel="noopener noreferrer" className={styles.primaryAction}>
                <ExternalLink size={18} />
                Get Directions
              </a>
            )}
            <button type="button" className={styles.secondaryAction} onClick={handleShare}>
              <Share2 size={18} />
              Invite Teammates
            </button>
          </div>
          {shareNotice && <p className={styles.shareNotice} role="status">{shareNotice}</p>}
        </section>
      </div>
    </div>
  );
};

export default BookingDetailsModal;
