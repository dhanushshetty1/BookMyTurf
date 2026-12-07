/**
 * "Gate's open" (design/gate-and-account-moments 34): once check-in opens for the player's next
 * game (an hour before), a full screen says so, counts down to kick-off and opens the entry pass
 * or directions. Shown once per game, only to players, while the app is open. Mounted once in the
 * root layout. The website shows the same screen on My bookings
 * (client/src/components/booking/moments/GateOpenMoment.tsx).
 */
import React, { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DoorOpen, MapPin, Navigation, QrCode } from 'lucide-react-native';
import { useAppSelector } from '../../store';
import { bookingsResource, useResource } from '../../lib/appData';
import { useAppHealth } from '../../lib/appHealth';
import { countdown, gateOpenBooking, gateOpenKey } from '../../utils/bookingMoments';
import { formatTime, slotTimeRange } from '../../utils/format';
import { useNow } from '../../utils/useNow';
import { BookingDetailsSheet } from './BookingDetailsSheet';
import { passDetails } from './bookingActions';
import { CardLabel, MomentCard, MomentScreen, cardStyles } from './moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

const SHOWN_KEY = 'turfarena.gateOpenShown';
/** Games remembered as shown (the newest are kept). */
const KEEP = 30;

export const GateOpenWatch: React.FC = () => {
  const user = useAppSelector((s) => s.auth.user);
  const health = useAppHealth();
  // Read only: Home and Bookings fetch these.
  const bookings = useResource(user?.role === 'USER' ? bookingsResource(user.id) : null, { fetch: false }).data?.bookings;
  const now = useNow(30_000);
  const [shown, setShown] = useState<string[] | null>(null);
  // Kept on screen while the pass is open, even once the game starts.
  const [pinned, setPinned] = useState<any>(null);
  const [showPass, setShowPass] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(SHOWN_KEY)
      .then((raw) => {
        const list = JSON.parse(raw || '[]');
        setShown(Array.isArray(list) ? list : []);
      })
      .catch(() => setShown([]));
  }, []);

  const next = shown && bookings && health.kind === 'ok' ? gateOpenBooking(bookings, now, shown) : null;
  const open = pinned || next;
  const openKey = open ? gateOpenKey(open) : null;

  // Remember it as soon as it shows, so it doesn't come back after a restart.
  useEffect(() => {
    if (!openKey || !shown || shown.includes(openKey)) return;
    void AsyncStorage.setItem(SHOWN_KEY, JSON.stringify([...shown, openKey].slice(-KEEP))).catch(() => undefined);
  }, [openKey, shown]);

  const close = () => {
    if (openKey && shown) setShown([...shown, openKey].slice(-KEEP));
    setPinned(null);
    setShowPass(false);
  };

  if (!open) return null;
  return (
    <>
      <GateOpenMoment booking={open} onClose={close} onShowPass={() => { setPinned(open); setShowPass(true); }} />
      <BookingDetailsSheet visible={showPass} onClose={close} data={passDetails(open)} />
    </>
  );
};

const GateOpenMoment: React.FC<{ booking: any; onClose: () => void; onShowPass: () => void }> = ({ booking, onClose, onShowPass }) => {
  useTheme();
  const now = useNow(1000);
  const start = booking.slot.startTimeUTC;
  const left = countdown(Date.parse(start), now);
  const court = `${booking.court?.name || 'Court'}${booking.bookingType === 'HALF' ? ' (half)' : ''}`;
  const mapsUrl = booking.turf?.googleMapsUrl;
  return (
    <MomentScreen
      tone="volt" icon={DoorOpen} ghost="GATE"
      chip={`Kick-off ${formatTime(start)} IST · ${booking.court?.name || 'Court'}`}
      title="Gate's open"
      body="Check-in is open. Show your entry pass at the gate and head straight onto the court."
      onClose={onClose}
      primary={{ label: 'Show entry pass', icon: QrCode, onPress: onShowPass }}
      secondary={mapsUrl ? [{ label: 'Directions', icon: Navigation, onPress: () => { void Linking.openURL(mapsUrl); } }] : []}
    >
      <MomentCard>
        <View style={[cardStyles.pad, cardStyles.row]}>
          <View>
            <CardLabel>{left ? 'Kick-off in' : 'Kick-off'}</CardLabel>
            <Text style={styles.count} accessibilityLabel={left ? `Kick-off in ${left}` : 'Starting now'}>{left || 'Now'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
            <Text style={styles.court} numberOfLines={1}>{court}</Text>
            <Text style={cardStyles.sub}>{slotTimeRange(booking.slot)} IST</Text>
          </View>
        </View>
        <View style={[cardStyles.infoRow, styles.venue]}>
          <MapPin size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={cardStyles.infoTitle} numberOfLines={1}>{booking.turf?.name || 'Your venue'}</Text>
            {booking.turf?.location ? <Text style={cardStyles.sub} numberOfLines={2}>{booking.turf.location}</Text> : null}
          </View>
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

const styles = createStyles(() => ({
  count: { fontFamily: fonts.condensedBlack, fontSize: 48, lineHeight: 52, color: colors.accent, marginTop: 2 },
  court: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink },
  venue: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.md },
}));
