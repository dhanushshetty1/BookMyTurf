import React, { useCallback, useEffect, useRef, useState } from 'react';
import { 
  Calendar, CheckCircle2, Clock3, IndianRupee, MapPin, 
  Share2, Trophy, Users, X, ExternalLink
} from 'lucide-react';
import styles from './BookingDetailsModal.module.css';
import { formatDate } from '../../../utils/formatDate';

interface BookingDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookingData: {
    booking?: any;
    bookings?: Array<{
      booking?: any;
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
  } | null;
}

const BookingDetailsModal: React.FC<BookingDetailsModalProps> = ({ isOpen, onClose, bookingData }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [shareNotice, setShareNotice] = useState('');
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
    } catch (error: any) {
      if (error?.name !== 'AbortError') setShareNotice('Could not share booking details. Please try again.');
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
          <h2 id="booking-details-title" className={styles.title}>{isCancelled ? 'Booking cancelled' : isConfirmed ? 'Booking details' : 'Payment pending'}</h2>
          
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
            {!sharedPass ? <div className={styles.passCodeList}>
              {passCodes.map((code) => <span key={code}>{code}</span>)}
            </div> : <div className={styles.passCode} aria-label={`Booking code ${bookingCode}`}>{bookingCode}</div>}
            <div>
              <h3>{sharedPass ? 'Entry pass' : 'Entry passes'}</h3>
              <p>{sharedPass
                ? `Show this code at the venue when you arrive${isMultiBooking ? `. It covers all ${bookings.length} slots` : ''}.`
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
