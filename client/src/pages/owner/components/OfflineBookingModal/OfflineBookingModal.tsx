import React, { useState, useEffect, useRef } from 'react';
import styles from './OfflineBookingModal.module.css';
import { bookingService } from '../../../../services/bookingService';
import { turfService } from '../../../../services/turfService';
import { X, User, Phone, CreditCard, AlertTriangle, Mail } from 'lucide-react';
import { formatTime } from '../../../../utils/formatTime';
import { toIsoDateKey } from '../../../../utils/formatDate';
import { phoneInputProps, sanitizePhoneInput } from '../../../../utils/phone';
import type { SavedWalkIn } from '../OwnerMoments/OwnerMoments';
import { apiErrorMessage } from '../../../../utils/apiError';
import { groupCourts } from '../../../../utils/courtSets';
import { rupees, sportLabel } from '../../../../utils/money';
import { useEscapeKey } from '../../../../hooks/useEscapeKey';
import { useNow } from '../../../../hooks/useNow';
import type { Turf } from '../../../../types/venue';

interface OfflineBookingModalProps {
  onClose: () => void;
  onRefresh: () => void;
  /** The saved walk-in (with its turf, court and slot), for the "Booked in" screen. */
  onBooked?: (walkIn: SavedWalkIn) => void;
  /** Start on this court, day and slot (a free cell on the day board). */
  initial?: { courtId: string; date: string; slotId: string } | null;
}

/** " · Football" for a court whose name doesn't already say its sport. */
const sportSuffix = (court: { name?: string; type?: string }) => {
  const sport = sportLabel(court.type);
  return sport && !String(court.name || '').toLowerCase().includes(sport.toLowerCase()) ? ` · ${sport}` : '';
};

type OfflineSlot = {
  id: string;
  status: string;
  startTimeUTC?: string;
  endTimeUTC?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  price?: number;
};

const OfflineBookingModal: React.FC<OfflineBookingModalProps> = ({ onClose, onRefresh, onBooked, initial }) => {
  const [myTurf, setMyTurf] = useState<Turf | null>(null);
  const [selectedCourtId, setSelectedCourtId] = useState('');
  // Most walk-ins play today, so the form starts there.
  const [date, setDate] = useState(() => initial?.date || toIsoDateKey(new Date()));
  const [selectedSlot, setSelectedSlot] = useState(initial?.slotId || '');
  // Read once, when the courts arrive.
  const startCourtId = useRef(initial?.courtId);
  const [bookingType, setBookingType] = useState<'FULL' | 'HALF'>('FULL');
  const [formData, setFormData] = useState({
    guestName: '',
    guestPhone: '',
    guestEmail: '',
  });
  const [isLoadingTurf, setIsLoadingTurf] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  useEscapeKey(onClose, !isLoading);
  const now = useNow();
  const todayKey = toIsoDateKey(new Date());

  useEffect(() => {
    turfService.getMyTurfs().then(data => {
      if (data.length > 0) {
        setMyTurf(data[0]);
        // Start on the first open court; paused ones can't take bookings.
        const firstOpen = groupCourts(data[0].courts || [], data[0].courtSets)
          .flatMap((entry) => (entry.kind === 'set' ? entry.courts : [entry.court]))
          .find((court) => court.status === 'ACTIVE');
        const start = (data[0].courts || []).find((court: { id: string; status: string }) => court.id === startCourtId.current && court.status === 'ACTIVE');
        const chosen = start || firstOpen;
        if (chosen) setSelectedCourtId(chosen.id);
      }
    }).catch(() => {
      setError('Could not load your courts. Close this window and try again.');
    }).finally(() => setIsLoadingTurf(false));
  }, []);

  const selectedCourt = myTurf?.courts?.find((c) => c.id === selectedCourtId);
  // Slots that haven't started yet (the server refuses the rest), in time order.
  const availableSlots: OfflineSlot[] = ((date && selectedCourt ? selectedCourt.slots || [] : []) as OfflineSlot[]).filter((slot: OfflineSlot) => {
    const slotDate = toIsoDateKey(slot.startTimeUTC || slot.date);
    return slotDate === date && Date.parse(slot.startTimeUTC || '') > now && (
      slot.status === 'AVAILABLE' ||
      (bookingType === 'HALF' && selectedCourt?.allowHalfCourtBooking && slot.status === 'PARTIALLY_BOOKED')
    );
  }).sort((a, b) => Date.parse(a.startTimeUTC || '') - Date.parse(b.startTimeUTC || ''));
  const getOfflineRate = (slot?: OfflineSlot | null) => {
    const durationMinutes = slot?.startTimeUTC && slot?.endTimeUTC
      ? (new Date(slot.endTimeUTC).getTime() - new Date(slot.startTimeUTC).getTime()) / 60_000
      : 60;
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return 0;
    const dateKey = slot?.startTimeUTC ? toIsoDateKey(slot.startTimeUTC) : date;
    const isWeekend = dateKey ? [0, 6].includes(new Date(`${dateKey}T00:00:00Z`).getUTCDay()) : false;
    const storedRate = Number(slot?.price);
    const courtRate = !selectedCourt
      ? (storedRate || 0)
      : (isWeekend ? selectedCourt.weekendPricePerHour || selectedCourt.pricePerHour : selectedCourt.pricePerHour);
    const fullHourlyRate = Number.isFinite(storedRate) && storedRate > 0 ? storedRate : courtRate;
    let hourlyRate = fullHourlyRate;
    if (bookingType === 'HALF') {
      const halfRate = isWeekend
        ? selectedCourt?.halfCourtWeekendPricePerHour || selectedCourt?.halfCourtPricePerHour
        : selectedCourt?.halfCourtPricePerHour;
      hourlyRate = halfRate || Math.ceil(fullHourlyRate / 2);
    }
    return Math.round(hourlyRate * durationMinutes / 60 * 100) / 100;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myTurf) return;
    if (!selectedSlot) {
      setError('Please select a time slot.');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const saved = await bookingService.createOfflineBooking({
        turfId: myTurf.id,
        courtId: selectedCourtId,
        slotId: selectedSlot,
        guestName: formData.guestName.trim(),
        guestPhone: formData.guestPhone.trim(),
        guestEmail: formData.guestEmail.trim() || undefined,
        bookingType
      });
      onRefresh();
      onClose();
      onBooked?.(saved);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save this walk-in booking. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modalContent}>
        <div className={styles.modalHeader}>
          <div>
            <h2>Add a walk-in booking</h2>
            <p className={styles.headerHint}>Books the slot so players can’t take it online. Payment is collected at the venue.</p>
          </div>
          <button type="button" onClick={onClose} className={styles.closeBtn} aria-label="Close walk-in booking"><X size={20} /></button>
        </div>

        {error && (
          <div className={styles.errorAlert} role="alert">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.formContainer}>
          <div className={styles.formGrid}>
            <div className={styles.inputGroup}>
              <label htmlFor="offline-booking-court">Court</label>
              <select
                id="offline-booking-court"
                value={selectedCourtId}
                onChange={event => {
                  setSelectedCourtId(event.target.value);
                  setBookingType('FULL');
                  setSelectedSlot('');
                }}
                required
                disabled={isLoadingTurf || !myTurf}
              >
                <option value="">Choose a court</option>
                {groupCourts(myTurf?.courts || [], myTurf?.courtSets).map((entry) => (entry.kind === 'set' ? (
                  <optgroup key={entry.key} label={entry.set.name}>
                    {entry.courts.map((c) => (
                      <option key={c.id} value={c.id} disabled={c.status !== 'ACTIVE'}>{c.name}{c.status !== 'ACTIVE' ? ' (paused)' : ''}</option>
                    ))}
                  </optgroup>
                ) : (
                  <option key={entry.key} value={entry.court.id} disabled={entry.court.status !== 'ACTIVE'}>
                    {entry.court.name}{sportSuffix(entry.court)}{entry.court.status !== 'ACTIVE' ? ' (paused)' : ''}
                  </option>
                )))}
              </select>
              {!isLoadingTurf && myTurf?.courts?.length === 0 && <small>No courts yet. Add a court before recording a walk-in booking.</small>}
              {!isLoadingTurf && !myTurf && !error && <small>Register your turf and add a court before recording a walk-in booking.</small>}
            </div>

            {selectedCourt?.allowHalfCourtBooking && (
              <div className={styles.inputGroup}>
                <label>Booking type</label>
                <div className={styles.segmented}>
                  <button type="button" aria-pressed={bookingType === 'FULL'} className={bookingType === 'FULL' ? styles.segmentActive : ''} onClick={() => { setBookingType('FULL'); setSelectedSlot(''); }}>Full court</button>
                  <button type="button" aria-pressed={bookingType === 'HALF'} className={bookingType === 'HALF' ? styles.segmentActive : ''} onClick={() => { setBookingType('HALF'); setSelectedSlot(''); }}>Half court</button>
                </div>
              </div>
            )}

            <div className={styles.inputGroup}>
              <label htmlFor="offline-booking-date">Date</label>
              <input
                id="offline-booking-date"
                type="date"
                min={todayKey}
                value={date}
                onChange={e => {
                  setDate(e.target.value);
                  setSelectedSlot('');
                }}
                required
              />
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="offline-booking-slot">Time</label>
              <select id="offline-booking-slot" value={selectedSlot} onChange={e => setSelectedSlot(e.target.value)} required disabled={!date}>
                <option value="" disabled>{!date ? 'Pick a date first' : availableSlots.length ? 'Choose a time' : 'No free slots on this date'}</option>
                {availableSlots.map(s => (
                  <option key={s.id} value={s.id}>
                    {formatTime(s.startTimeUTC || s.startTime || '')} – {formatTime(s.endTimeUTC || s.endTime || '')} · {s.status === 'PARTIALLY_BOOKED' ? '1/2 booked · ' : ''}{rupees(getOfflineRate(s))}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="offline-guest-name">Guest name</label>
              <div className={styles.inputWrapper}>
                <User size={18} aria-hidden="true" />
                <input
                  id="offline-guest-name"
                  type="text"
                  value={formData.guestName} 
                  onChange={e => setFormData({...formData, guestName: e.target.value})} 
                  placeholder="Full name"
                  minLength={2}
                  maxLength={100}
                  required 
                />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="offline-guest-phone">Guest phone</label>
              <div className={styles.inputWrapper}>
                <Phone size={18} aria-hidden="true" />
                <input
                  id="offline-guest-phone"
                  {...phoneInputProps}
                  value={formData.guestPhone}
                  onChange={e => setFormData({ ...formData, guestPhone: sanitizePhoneInput(e.target.value) })}
                  required 
                />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="offline-guest-email">Guest email (optional)</label>
              <div className={styles.inputWrapper}>
                <Mail size={18} aria-hidden="true" />
                <input id="offline-guest-email" type="email" autoComplete="email" value={formData.guestEmail} onChange={e => setFormData({...formData, guestEmail: e.target.value})} placeholder="To send a confirmation" />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="offline-booking-amount">Amount to collect</label>
              <div className={styles.inputWrapper}>
                <CreditCard size={18} aria-hidden="true" />
                <input 
                  id="offline-booking-amount"
                  type="text"
                  value={selectedSlot ? rupees(getOfflineRate(availableSlots.find(slot => slot.id === selectedSlot))) : ''}
                  placeholder="Pick a time to see the price"
                  readOnly
                  aria-readonly="true"
                />
              </div>
            </div>
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.submitBtn} disabled={isLoading || !selectedSlot}>
              {isLoading ? 'Saving…' : 'Save booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default OfflineBookingModal;
