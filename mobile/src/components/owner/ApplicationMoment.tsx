/**
 * A venue owner's application (design/gate-and-account-moments 37–39): "In review" (amber) after
 * applying, "You're in" (volt) once approved, with the steps left to go live, and "Not this time"
 * (orange) with what to fix and a way to apply again. The website shows the same screens
 * (client/src/pages/OwnerOnboarding/ApplicationMoment.tsx).
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Check, FileText, Pencil } from 'lucide-react-native';
import { formatDayLabel, formatTime, todayIsoInIndia, toIsoDateKey } from '../../utils/format';
import { applicationRef, applicationSteps, fixList, type OwnerApplicationView } from '../../utils/ownerApplication';
import { CardLabel, MOMENT_TONES, MomentCard, MomentScreen, Timeline, cardStyles, type MomentAction } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

/** "Today, 9:20 AM IST" or "Tue, 24 Nov, 9:20 AM IST". */
const when = (iso: string) => `${toIsoDateKey(iso) === todayIsoInIndia() ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

type Props = {
  application: Pick<OwnerApplicationView, 'id' | 'turfName' | 'turfLocation' | 'email' | 'status' | 'reviewNote' | 'createdAt' | 'updatedAt' | 'invitedAt' | 'completedAt'>;
  onClose: () => void;
  /** The main button: "Done", "Finish registration", "Fix and reapply"… */
  primary: MomentAction;
  secondary?: MomentAction[];
};

export const ApplicationMoment: React.FC<Props> = ({ application: app, onClose, primary, secondary = [] }) => {
  useTheme();
  const ref = applicationRef(app.id);

  if (app.status === 'REJECTED') {
    const fixes = fixList(app.reviewNote);
    return (
      <MomentScreen
        tone="orange" icon={Pencil} ghost="FIX" badge="OWNER"
        chip="Not approved · reapply any time" title="Not this time"
        body={`We couldn't approve ${app.turfName} yet.${fixes.length ? ' Fix the points below and apply again.' : ' Check your details and apply again.'}`}
        onClose={onClose}
        primary={primary}
        secondary={secondary}
      >
        <MomentCard>
          <View style={cardStyles.pad}>
            <View style={cardStyles.row}>
              <CardLabel>What to fix</CardLabel>
              {fixes.length ? <Text style={[styles.count, { color: MOMENT_TONES.orange.ink }]}>{fixes.length === 1 ? '1 item' : `${fixes.length} items`}</Text> : null}
            </View>
            {fixes.length ? fixes.map((fix, i) => (
              <View key={fix} style={styles.fix}>
                <View style={styles.fixNo}><Text style={[styles.fixNoText, { color: MOMENT_TONES.orange.ink }]}>{i + 1}</Text></View>
                <Text style={[cardStyles.infoTitle, { flex: 1 }]}>{fix}</Text>
              </View>
            )) : <Text style={cardStyles.cardNote}>Make sure the venue name, location and your phone number are right, and add anything that helps us check the venue.</Text>}
          </View>
          <View style={styles.foot}>
            <Text style={styles.footText}>Ref {ref} · Reviewed {when(app.updatedAt)}</Text>
          </View>
        </MomentCard>
      </MomentScreen>
    );
  }

  const review = app.status === 'PENDING';
  return (
    <MomentScreen
      tone={review ? 'amber' : 'volt'} icon={review ? FileText : Check} ghost={review ? 'REVIEW' : 'YES'} badge="OWNER"
      chip={review ? 'Application received' : 'Application approved'}
      title={review ? 'In review' : "You're in"}
      body={review
        ? `Thanks for applying to list ${app.turfName}. Our team checks every venue before it goes live.`
        : app.status === 'COMPLETED'
          ? `${app.turfName} is approved and your owner account is ready. Add courts and slots to go live.`
          : `${app.turfName} is approved. Create your owner account, then add courts and slots to go live.`}
      onClose={onClose}
      primary={primary}
      secondary={secondary}
    >
      <MomentCard>
        <View style={[cardStyles.pad, styles.venueHead]}>
          <View style={{ flex: 1 }}>
            <CardLabel>Venue</CardLabel>
            <Text style={cardStyles.title} numberOfLines={1}>{app.turfName}</Text>
            <Text style={cardStyles.sub} numberOfLines={1}>{app.turfLocation}</Text>
          </View>
          <View style={styles.ref}><Text style={styles.refText}>{ref}</Text></View>
        </View>
        <View style={styles.track}>
          <Timeline steps={applicationSteps(app, when)} ink={MOMENT_TONES[review ? 'amber' : 'volt'].ink} />
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

const styles = createStyles(() => ({
  count: { fontFamily: fonts.bodyBold, fontSize: 13 },
  fix: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  fixNo: { width: 22, height: 22, borderRadius: 4, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  fixNoText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  foot: { paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  footText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  venueHead: { flexDirection: 'row', alignItems: 'flex-start' },
  ref: { borderWidth: 1, borderColor: colors.border, borderRadius: 4, paddingHorizontal: 6, height: 22, justifyContent: 'center' },
  refText: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.6, color: colors.muted },
  track: { paddingHorizontal: 18, paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.border },
}));
