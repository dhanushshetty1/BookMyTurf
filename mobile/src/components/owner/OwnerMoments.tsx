/**
 * Owner moments (design/more-moments): "Booked in" after a walk-in is added (24)
 * and "Live now" after a new offer is created (25). Only positive numbers, as on every owner
 * screen: what was earned and games today, never open or unsold slots. The website shows the same
 * screens (client/src/pages/owner/components/OwnerMoments.tsx).
 */
import React from 'react';
import { Share, Text, View } from 'react-native';
import { CalendarDays, Pencil, Plus, Receipt, Share2, Tag, TicketPercent, UserPlus } from 'lucide-react-native';
import { WEB_URL } from '../../lib/config';
import type { Offer } from '../../services/offers';
import { formatDayLabel, formatTime, rupees, slotTimeRange, todayIsoInIndia, toIsoDateKey } from '../../utils/format';
import { walkInReceipt, maskPhone, initialsOf, offerBig, offerShareText } from '../../utils/ownerMoments';
import { BigNumber, CardLabel, MomentCard, MomentScreen, cardStyles } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

/** A walk-in as the server returns it after saving (with its turf, court and slot). */
export type SavedWalkIn = {
  bookingCode?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  totalAmount?: number;
  bookingType?: 'FULL' | 'HALF';
  turf?: { name?: string | null } | null;
  court?: { name?: string | null } | null;
  slot?: { startTimeUTC: string; endTimeUTC: string } | null;
};

/** The walk-in is booked: who, which court, when, what to collect, and today so far. */
export const WalkInMoment: React.FC<{
  walkIn: SavedWalkIn;
  /** Today's games and earnings (shown only when the walk-in plays today and there is something to show). */
  today: { games: number; earned: number } | null;
  onClose: () => void;
  onAddAnother: () => void;
  onSchedule: () => void;
}> = ({ walkIn, today, onClose, onAddAnother, onSchedule }) => {
  useTheme();
  const start = walkIn.slot?.startTimeUTC;
  const isToday = start ? toIsoDateKey(start) === todayIsoInIndia() : false;
  const court = `${walkIn.court?.name || 'Court'}${walkIn.bookingType === 'HALF' ? ' (half)' : ''}`;
  const name = walkIn.guestName || 'Walk-in';
  return (
    <MomentScreen
      tone="volt" icon={UserPlus} ghost="DESK" badge="OWNER"
      chip={`Walk-in added · ${walkIn.court?.name || 'Court'} · ${formatTime(start)}`}
      title="Booked in"
      body="The slot is blocked for online players and the receipt is ready to send."
      onClose={onClose}
      primary={{ label: 'Add another walk-in', icon: Plus, onPress: onAddAnother }}
      secondary={[
        { label: 'Send receipt', icon: Receipt, onPress: () => { void Share.share({ message: walkInReceipt(walkIn) }); } },
        { label: "Today's schedule", icon: CalendarDays, onPress: onSchedule },
      ]}
    >
      <MomentCard>
        <View style={[cardStyles.pad, { gap: space.md }]}>
          <View style={styles.person}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{initialsOf(name)}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={cardStyles.title} numberOfLines={1}>{name}</Text>
              <Text style={[cardStyles.sub, { marginTop: 1 }]}>{[maskPhone(walkIn.guestPhone), 'Walk-in'].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={cardStyles.badge}><Text style={cardStyles.badgeText}>Pay at venue</Text></View>
          </View>
          <View style={styles.facts}>
            <View style={{ flex: 1 }}><CardLabel>Court</CardLabel><Text style={cardStyles.value} numberOfLines={1}>{court}</Text></View>
            <View style={{ flex: 1 }}><CardLabel>{isToday ? 'Today' : formatDayLabel(start)}</CardLabel><Text style={cardStyles.value}>{slotTimeRange(walkIn.slot)}</Text></View>
            <View style={{ flex: 1 }}><CardLabel>To collect</CardLabel><Text style={cardStyles.value}>{rupees(walkIn.totalAmount)}</Text></View>
          </View>
        </View>
      </MomentCard>
      {isToday && today && today.games > 0 ? (
        <MomentCard style={{ marginTop: space.md }}>
          <View style={cardStyles.pad}>
            <CardLabel>Today so far</CardLabel>
            <View style={[cardStyles.row, { justifyContent: 'flex-start', gap: space.xxl }]}>
              <View><BigNumber color={colors.accent}>{rupees(today.earned)}</BigNumber><Text style={cardStyles.sub}>earned</Text></View>
              <View><BigNumber>{today.games}</BigNumber><Text style={cardStyles.sub}>{today.games === 1 ? 'game' : 'games'}</Text></View>
            </View>
          </View>
        </MomentCard>
      ) : null}
    </MomentScreen>
  );
};

/** A new offer is saved: what players get, when it runs, and a way to share it. */
export const OfferLiveMoment: React.FC<{ offer: Offer; onClose: () => void; onEdit: () => void; onAll: () => void }> = ({ offer, onClose, onEdit, onAll }) => {
  useTheme();
  const live = offer.status === 'ACTIVE';
  const scheduled = offer.status === 'SCHEDULED';
  const hiddenCode = offer.kind === 'COUPON' && offer.code && !offer.showCode;
  return (
    <MomentScreen
      tone="volt" icon={Tag} ghost="DEAL" badge="OWNER"
      chip={live ? 'Offer live · players can book it now' : scheduled ? `Offer scheduled · starts ${formatDayLabel(offer.startsAt)}` : 'Offer saved · paused'}
      title={live ? 'Live now' : scheduled ? 'All set' : 'Saved'}
      body={live
        ? hiddenCode
          ? 'Players who type the code get the offer price at checkout. Share it with your regulars.'
          : "It's on your venue page and in search. Players get the offer price at checkout."
        : scheduled
          ? `It goes live on ${formatDayLabel(offer.startsAt)}. Players will get the offer price at checkout.`
          : 'Players won\'t see it until you resume it on Offers.'}
      onClose={onClose}
      primary={{ label: 'Share offer', icon: Share2, onPress: () => { void Share.share({ message: offerShareText(offer, WEB_URL) }); } }}
      secondary={[{ label: 'Edit offer', icon: Pencil, onPress: onEdit }, { label: 'All offers', icon: TicketPercent, onPress: onAll }]}
    >
      <View style={styles.ticket}>
        <View style={cardStyles.row}>
          <Text style={styles.ticketKind} numberOfLines={1}>{offer.title || offer.kindLabel}</Text>
          {offer.code ? <View style={styles.codeTag}><Text style={styles.codeTagText}>{offer.code}</Text></View> : null}
        </View>
        <Text style={styles.ticketBig}>{offerBig(offer)}</Text>
        <Text style={styles.ticketSub}>{[offer.kindLabel, ...offer.conditions].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={styles.tiles}>
        {offer.maxDiscount ? <Tile value={rupees(offer.maxDiscount)} label="Most off a booking" /> : null}
        <Tile value={offer.endsAt ? formatDayLabel(offer.endsAt) : 'No end'} label="Runs until" />
        {offer.venue?.name ? <Tile value={offer.venue.name} label="Venue" /> : null}
      </View>
    </MomentScreen>
  );
};

const Tile: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <View style={styles.tile}>
    <Text style={styles.tileValue} numberOfLines={1}>{value}</Text>
    <Text style={[cardStyles.sub, { marginTop: 2 }]} numberOfLines={2}>{label}</Text>
  </View>
);

const styles = createStyles(() => ({
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accent },
  facts: { flexDirection: 'row', gap: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  ticket: { backgroundColor: colors.primary, borderRadius: 14, padding: 18, gap: 4 },
  ticketKind: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.onAccent, flexShrink: 1 },
  ticketBig: { fontFamily: fonts.condensedBlack, fontSize: 44, lineHeight: 48, color: colors.onAccent, textTransform: 'uppercase' },
  ticketSub: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onAccent },
  codeTag: { backgroundColor: colors.onAccent, borderRadius: 4, paddingHorizontal: 8, height: 24, justifyContent: 'center' },
  codeTagText: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 0.8, color: colors.primary },
  tiles: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  tile: { flex: 1, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 10, padding: 12 },
  tileValue: { fontFamily: fonts.condensedItalic, fontSize: 20, color: colors.accent },
}));
