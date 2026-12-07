import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { CreditCard, Mail, Phone, User } from 'lucide-react-native';
import { Alert, Button, DateField, Input, Loader, Segmented, Select, Sheet } from '../ui';
import { colors, radius, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { bookingService, turfService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { rupees, slotTimeRange, sportLabel, toIsoDateKey, todayIsoInIndia } from '../../utils/format';
import { bookingAmountForSlot, type BookingType } from '../../utils/pricing';
import { useNow } from '../../utils/useNow';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput } from '../../utils/phone';
import type { SavedWalkIn } from './OwnerMoments';
import { groupCourts } from '../../utils/courtSets';

/** Courts players can be booked on, labelled "Tennis courts · Court 1" for a set or "Cricket" alone. */
const courtOptions = (turf: any) => groupCourts<any>(turf?.courts || [], turf?.courtSets).flatMap((entry) => (entry.kind === 'set'
  ? entry.courts.filter((c: any) => c.status === 'ACTIVE').map((c: any) => ({ value: c.id, label: `${entry.set.name} · ${c.name}` }))
  : entry.court.status === 'ACTIVE'
    ? [{ value: entry.court.id, label: String(entry.court.name).toLowerCase().includes(sportLabel(entry.court.type).toLowerCase()) ? entry.court.name : `${entry.court.name} · ${sportLabel(entry.court.type)}` }]
    : []));

/** Mount while open (state resets on each mount). */
/** `onSaved` gets the saved walk-in (with its turf, court and slot) for the "Booked in" screen. */
/** `initial`: start on this court, day and slot (a free cell on the day board). */
export const OfflineBookingSheet: React.FC<{
  visible: boolean; onClose: () => void; onSaved: (walkIn: SavedWalkIn) => void;
  initial?: { courtId: string; date: string; slotId: string };
}> = ({ visible, onClose, onSaved, initial }) => {
  useTheme();
  const [turf, setTurf] = useState<any>(null);
  const [loadingTurf, setLoadingTurf] = useState(true);
  const [courtId, setCourtId] = useState('');
  // Most walk-ins play today, so the form starts there.
  const [date, setDate] = useState(() => initial?.date || todayIsoInIndia());
  const [slotId, setSlotId] = useState(initial?.slotId || '');
  const [bookingType, setBookingType] = useState<BookingType>('FULL');
  const [guest, setGuest] = useState({ guestName: '', guestPhone: '', guestEmail: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  // Read once, when the courts arrive.
  const startCourtId = useRef(initial?.courtId);

  useEffect(() => {
    turfService.getMyTurfs()
      .then((data) => {
        const first = data[0] || null;
        setTurf(first);
        const options = courtOptions(first);
        setCourtId(options.find((o) => o.value === startCourtId.current)?.value || options[0]?.value || '');
      })
      .catch(() => setError('Could not load your courts. Close this window and try again.'))
      .finally(() => setLoadingTurf(false));
  }, []);

  const now = useNow();
  const court = turf?.courts?.find((c: any) => c.id === courtId);
  // Slots that haven't started yet (the server refuses the rest), in time order.
  const slots = date && court ? (court.slots || []).filter((s: any) =>
    toIsoDateKey(s.startTimeUTC) === date && new Date(s.startTimeUTC).getTime() > now && (
      s.status === 'AVAILABLE' || (bookingType === 'HALF' && court.allowHalfCourtBooking && s.status === 'PARTIALLY_BOOKED')
    )).sort((a: any, b: any) => new Date(a.startTimeUTC).getTime() - new Date(b.startTimeUTC).getTime()) : [];
  const selectedSlot = slots.find((s: any) => s.id === slotId);
  const amount = selectedSlot ? bookingAmountForSlot(court, selectedSlot, bookingType) : 0;

  const submit = async () => {
    if (!selectedSlot) { setError('Please select a time slot.'); return; }
    if (guest.guestName.trim().length < 2) { setError('Enter the guest name (at least 2 characters).'); return; }
    if (!isValidPhone(guest.guestPhone)) { setError(`Guest phone: ${PHONE_ERROR}`); return; }
    setIsLoading(true); setError('');
    try {
      const saved = await bookingService.createOfflineBooking({
        turfId: turf.id, courtId, slotId, bookingType,
        guestName: guest.guestName.trim(),
        guestPhone: guest.guestPhone.trim(),
        guestEmail: guest.guestEmail.trim() || undefined,
      });
      onClose();
      onSaved(saved);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save this walk-in booking. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      full
      title="Add a walk-in booking"
      subtitle="Books the slot so players can’t take it online. Payment is collected at the venue."
      footer={<Button title={isLoading ? 'Saving…' : 'Save booking'} loading={isLoading} disabled={!selectedSlot} onPress={submit} />}
    >
      <Alert message={error} />
      {loadingTurf ? <Loader /> : !turf ? (
        <Text style={type.body}>Register your turf and add a court before recording a walk-in booking.</Text>
      ) : !courtOptions(turf).length ? (
        <Text style={type.body}>
          {turf.courts?.length ? 'All your courts are paused. Reopen one on My Turf to add a booking.' : 'No courts yet. Add a court before recording a walk-in booking.'}
        </Text>
      ) : (
        <>
          <Select
            label="Court"
            value={courtId}
            options={courtOptions(turf)}
            onChange={(v) => { setCourtId(v); setBookingType('FULL'); setSlotId(''); }}
          />
          {court?.allowHalfCourtBooking ? (
            <Segmented
              value={bookingType}
              onChange={(v) => { setBookingType(v); setSlotId(''); }}
              options={[{ value: 'FULL', label: 'Full court' }, { value: 'HALF', label: 'Half court' }]}
              style={{ marginBottom: space.md }}
            />
          ) : null}
          <DateField label="Date" value={date} onChange={(v) => { setDate(v); setSlotId(''); }} />
          <Select
            label="Time"
            value={slotId}
            disabled={!date}
            placeholder={!date ? 'Pick a date first' : slots.length ? 'Choose a time' : 'No free slots on this date'}
            options={slots.map((s: any) => ({ value: s.id, label: `${slotTimeRange(s)} · ${s.status === 'PARTIALLY_BOOKED' ? '1/2 booked · ' : ''}${rupees(bookingAmountForSlot(court, s, bookingType))}` }))}
            onChange={setSlotId}
          />
          <Input label="Guest name" icon={User} value={guest.guestName} onChangeText={(v) => setGuest((g) => ({ ...g, guestName: v }))} placeholder="Full name" maxLength={100} />
          <Input label="Guest phone" icon={Phone} value={guest.guestPhone} onChangeText={(v) => setGuest((g) => ({ ...g, guestPhone: sanitizePhoneInput(v) }))} {...phoneInputProps} />
          <Input label="Guest email (optional)" icon={Mail} value={guest.guestEmail} onChangeText={(v) => setGuest((g) => ({ ...g, guestEmail: v }))} placeholder="To send a confirmation" maxLength={254} keyboardType="email-address" autoCapitalize="none" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.mint, borderRadius: radius.md, padding: space.md }}>
            <CreditCard size={18} color={colors.accent} />
            <Text style={[type.body, { flex: 1 }]}>Booking total</Text>
            <Text style={[type.h3]}>{rupees(amount)}</Text>
          </View>
        </>
      )}
    </Sheet>
  );
};
