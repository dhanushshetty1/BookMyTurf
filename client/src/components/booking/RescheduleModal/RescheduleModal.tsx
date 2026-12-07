import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import DateSlider from '../../../pages/TurfDetails/DateSlider';
import { bookingService, type PlayerBooking, type RescheduleOptions } from '../../../services/bookingService';
import { apiErrorMessage } from '../../../utils/apiError';
import { formatDate, toIsoDateKey } from '../../../utils/formatDate';
import { formatTime } from '../../../utils/formatTime';
import { rupees } from '../../../utils/money';
import styles from './RescheduleModal.module.css';


/** Days offered for a reschedule (the server still keeps to the booking window). */
const DAYS_SHOWN = 14;

const addDays = (key: string, days: number) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * Reschedule a booking: pick a day, then a free time at the same venue, sport and price. Free of
 * charge, the entry pass stays the same. Same as the app's Reschedule booking.
 */
const RescheduleModal: React.FC<{ booking: PlayerBooking; onClose: () => void; onMoved: (booking: PlayerBooking) => void }> = ({ booking, onClose, onMoved }) => {
  const today = toIsoDateKey(new Date());
  const dates = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i)), [today]);
  const bookingDay = toIsoDateKey(booking.slot?.startTimeUTC);
  const [date, setDate] = useState(dates.includes(bookingDay) ? bookingDay : today);
  const [options, setOptions] = useState<RescheduleOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a loading flag for the request below
    setLoading(true);
    bookingService.rescheduleOptions(booking.id, date)
      .then((result) => { if (live) { setOptions(result); setError(''); } })
      .catch((err) => { if (live) setError(apiErrorMessage(err, 'Could not load free times. Check your connection and try again.')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [booking.id, date]);

  const chosen = options?.slots.find((s) => s.slotId === picked) || null;
  const movesLeft = options?.movesLeft ?? 0;

  const move = async () => {
    if (!chosen) return;
    setMoving(true);
    setError('');
    try {
      onMoved(await bookingService.reschedule(booking.id, chosen.slotId));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not reschedule the booking. Please try again.'));
      setPicked(null);
      // The time may have just gone: show what's free now.
      bookingService.rescheduleOptions(booking.id, date).then(setOptions).catch(() => undefined);
    } finally {
      setMoving(false);
    }
  };

  return (
    <div className={styles.overlay} role="presentation" onClick={onClose}>
      <div ref={dialogRef} tabIndex={-1} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="reschedule-title" onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <div>
            <h2 id="reschedule-title">Reschedule booking</h2>
            <p>Now {formatDate(booking.slot?.startTimeUTC)}, {formatTime(booking.slot?.startTimeUTC)} · {booking.court?.name || 'Court'}</p>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        {options && !options.canMove ? (
          <p className={styles.info} role="status">{options.reason}</p>
        ) : (
          <>
            <p className={styles.note}>
              Free of charge: same venue and sport, same price ({rupees(options?.price)}). Your entry pass stays the same.
              {options ? ` ${movesLeft === 1 ? 'You can reschedule it once.' : `You can reschedule it ${movesLeft} more times.`}` : ''}
            </p>
            <DateSlider dates={dates} selected={date} onSelect={(d) => { setDate(d); setPicked(null); }} emptyText="No dates" />
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div className={styles.slots} aria-busy={loading}>
              {loading ? <p className={styles.empty}>Finding free times…</p> : options?.slots.length ? options.slots.map((slot) => (
                <button
                  key={slot.slotId}
                  type="button"
                  className={`${styles.slot} ${slot.slotId === picked ? styles.slotActive : ''}`}
                  aria-pressed={slot.slotId === picked}
                  onClick={() => setPicked(slot.slotId)}
                >
                  <strong>{formatTime(slot.startTimeUTC)}</strong>
                  <span>{slot.courtName}</span>
                </button>
              )) : options ? <p className={styles.empty}>No free times at this price on this day. Try another day.</p> : null}
            </div>
            <button type="button" className={`btn-primary ${styles.confirm}`} disabled={!chosen || moving} onClick={() => void move()}>
              <CalendarClock size={18} />
              {moving ? 'Rescheduling…' : chosen ? `Reschedule to ${formatDate(chosen.startTimeUTC)}, ${formatTime(chosen.startTimeUTC)}` : 'Pick a new time'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default RescheduleModal;
