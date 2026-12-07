/**
 * "You're live" (design/gate-and-account-moments, round 5): shows once, on the owner's home, when a
 * new venue first has courts players can book (utils/accountMoments venueLive). Says how many courts
 * take bookings and the first slot, and offers the booking link to share. The website shows the same
 * screen (client/src/pages/owner/components/VenueLiveMoment/VenueLiveMoment.tsx).
 */
import React from 'react';
import { Share, Text, View } from 'react-native';
import { Eye, Radio, Share2 } from 'lucide-react-native';
import { WEB_URL } from '../../lib/config';
import { formatDayLabel, formatTime, todayIsoInIndia, toIsoDateKey } from '../../utils/format';
import type { VenueLive } from '../../utils/accountMoments';
import { CardLabel, MomentCard, MomentScreen, cardStyles } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

type ShareableTurf = { id: string; name: string; location?: string | null; googleMapsUrl?: string | null };

/** The venue's booking link for players, when the website is configured. */
export const turfLink = (turf: { id: string }) => (WEB_URL ? `${WEB_URL}/turfs/${turf.id}` : null);

/** What players get when the owner shares their turf: a booking link when the website is configured. */
export const shareTurf = (turf: ShareableTurf) => Share.share({
  title: turf.name,
  message: [
    `Book a slot at ${turf.name}${turf.location ? `, ${turf.location}` : ''} on TurfArena.`,
    turfLink(turf),
    turf.googleMapsUrl || null,
  ].filter(Boolean).join('\n'),
}).catch(() => undefined);

const when = (iso: string) => `${toIsoDateKey(iso) === todayIsoInIndia() ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

type Props = {
  turf: ShareableTurf & { address?: string | null };
  live: VenueLive;
  onClose: () => void;
  /** Open the venue as players see it. */
  onView: () => void;
};

export const VenueLiveMoment: React.FC<Props> = ({ turf, live, onClose, onView }) => {
  useTheme();
  const link = turfLink(turf);
  return (
    <MomentScreen
      tone="volt" icon={Radio} ghost="LIVE" badge="OWNER"
      chip="Bookings open" title="You're live"
      body={`${turf.name} is on TurfArena. Players can find it and book your open slots now.`}
      onClose={onClose}
      primary={{ label: 'Share booking link', icon: Share2, onPress: () => void shareTurf(turf) }}
      secondary={[{ label: 'See it as a player', icon: Eye, onPress: onView }, { label: 'Done', onPress: onClose }]}
    >
      <MomentCard>
        <View style={cardStyles.pad}>
          <View>
            <CardLabel>Venue</CardLabel>
            <Text style={cardStyles.title} numberOfLines={1}>{turf.name}</Text>
            <Text style={cardStyles.sub} numberOfLines={1}>{turf.address || turf.location}</Text>
          </View>
        </View>
        <View style={styles.lines}>
          <Line label="Courts taking bookings" value={String(live.courts)} />
          <Line label="First slot" value={when(live.firstSlot)} />
        </View>
        {link ? (
          <View style={styles.link}>
            <Text style={cardStyles.label}>Booking link for players</Text>
            <Text style={styles.linkText} numberOfLines={1} selectable>{link.replace(/^https?:\/\//, '')}</Text>
          </View>
        ) : null}
      </MomentCard>
    </MomentScreen>
  );
};

const Line: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={cardStyles.lineItem}>
    <Text style={cardStyles.sub}>{label}</Text>
    <Text style={[cardStyles.infoTitle, { flexShrink: 1, textAlign: 'right' }]}>{value}</Text>
  </View>
);

const styles = createStyles(() => ({
  lines: { gap: 8, paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border },
  link: { gap: 4, paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border },
  linkText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.accent },
}));
