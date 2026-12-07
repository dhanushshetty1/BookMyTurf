/**
 * The gate scan results (design/gate-and-account-moments 29–32): "Checked in" (volt), "Already in"
 * (amber), "Too early" (grey) and "Not valid" (red), with the whole top in the status colour so the
 * answer reads from arm's length. Scan next is always the main button. The website shows the same
 * screens (client/src/pages/owner/components/GateScanMoment/GateScanMoment.tsx).
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Ban, Check, Clock, DoorOpen, LifeBuoy, Repeat2, ScanLine, Search, Undo2 } from 'lucide-react-native';
import { formatTime } from '../../utils/format';
import { gateAgo, gateCourts, gateReason, gateState, gateTimes, gateWait, type GateScan } from '../../utils/gateScan';
import { CardLabel, MOMENT_TONES, MomentCard, MomentScreen, cardStyles, type MomentAction } from '../booking/moments/MomentScreen';
import { colors, createStyles, fonts, space } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

type Props = {
  scan: GateScan;
  now: number;
  /** A button is busy (undo, early entry). */
  busy: 'undo' | 'early' | null;
  onClose: () => void;
  onScanNext: () => void;
  onUndo: () => void;
  onAllowEarly: () => void;
  /** Opens Bookings searched for this code. */
  onFind: (code: string) => void;
  onHelp: () => void;
};

export const GateScanMoment: React.FC<Props> = ({ scan, now, busy, onClose, onScanNext, onUndo, onAllowEarly, onFind, onHelp }) => {
  useTheme();
  const state = gateState(scan);
  const scanNext: MomentAction = { label: 'Scan next', icon: ScanLine, onPress: onScanNext };
  const code = scan.pass?.code || scan.refusal?.details.code || '';

  if (scan.pass) {
    const pass = scan.pass;
    const again = state === 'again';
    const undo: MomentAction = { label: 'Undo check-in', icon: Undo2, onPress: onUndo, loading: busy === 'undo', loadingLabel: 'Undoing…' };
    return (
      <MomentScreen
        flood tone={again ? 'amber' : 'volt'} icon={again ? Repeat2 : Check} ghost={again ? 'AGAIN' : 'GO'} badge="OWNER"
        chip={again ? 'Pass already used today' : 'Valid pass · let them in'}
        title={again ? 'Already in' : 'Checked in'}
        onClose={onClose}
        primary={scanNext}
        secondary={again
          ? [{ label: 'Let them in', icon: DoorOpen, onPress: onClose }, { label: 'View booking', icon: Search, onPress: () => onFind(code) }]
          : [undo, { label: 'View booking', icon: Search, onPress: () => onFind(code) }]}
      >
        <MomentCard>
          <View style={cardStyles.pad}>
            {again ? (
              <View style={cardStyles.row}>
                <View>
                  <CardLabel>First checked in</CardLabel>
                  <Text style={[styles.bigTime, { color: MOMENT_TONES.amber.ink }]}>{formatTime(pass.checkedInAt)}</Text>
                </View>
                <Text style={styles.aside}>IST · {gateAgo(pass.checkedInAt, now)}</Text>
              </View>
            ) : (
              <View>
                <CardLabel>Player</CardLabel>
                <Text style={styles.name} numberOfLines={1}>{pass.name}</Text>
              </View>
            )}
            <View style={styles.pair}>
              {again ? <Fact label="Player" value={pass.name} /> : null}
              <Fact label="Court" value={gateCourts(pass.courts, pass.bookingType)} />
              <Fact label="Time · IST" value={gateTimes(pass.startTimeUTC, pass.endTimeUTC)} />
            </View>
          </View>
          <View style={styles.foot}>
            <Text style={styles.footText}>Pass {pass.code}</Text>
            <Text style={styles.footText}>{again ? 'Scanned again' : `Checked in ${formatTime(pass.checkedInAt)}`}</Text>
          </View>
        </MomentCard>
      </MomentScreen>
    );
  }

  const refusal = scan.refusal;
  const d = refusal.details;

  if (state === 'early') {
    const secondary: MomentAction[] = [
      ...(d.canAllowEarly ? [{ label: 'Allow early entry', icon: DoorOpen, onPress: onAllowEarly, loading: busy === 'early', loadingLabel: 'Letting in…' }] : []),
      { label: 'View booking', icon: Search, onPress: () => onFind(code) },
    ];
    return (
      <MomentScreen
        flood tone="grey" icon={Clock} ghost="WAIT" badge="OWNER"
        chip="Booking found · not open yet" title="Too early"
        onClose={onClose}
        primary={scanNext}
        secondary={secondary}
      >
        <MomentCard>
          <View style={cardStyles.pad}>
            <View style={cardStyles.row}>
              <View>
                <CardLabel>Check-in opens at</CardLabel>
                <Text style={styles.bigTime}>{formatTime(d.opensAt)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.asideStrong}>IST</Text>
                <Text style={styles.aside}>{gateWait(d.opensAt, now)}</Text>
              </View>
            </View>
            <View style={[styles.pair, styles.divided]}>
              <Fact label="Player" value={d.name || 'Player'} />
              <Fact label="Game" value={`${gateCourts(d.courts, d.bookingType)} · ${formatTime(d.startTimeUTC)}`} />
            </View>
          </View>
        </MomentCard>
      </MomentScreen>
    );
  }

  const reason = gateReason(refusal);
  return (
    <MomentScreen
      flood tone="red" icon={Ban} ghost="STOP" badge="OWNER"
      chip="Do not allow entry" title="Not valid"
      onClose={onClose}
      primary={scanNext}
      secondary={[{ label: 'Find booking', icon: Search, onPress: () => onFind(code) }, { label: 'Get help', icon: LifeBuoy, onPress: onHelp }]}
    >
      <MomentCard>
        <View style={cardStyles.pad}>
          <View>
            <CardLabel>Reason</CardLabel>
            <Text style={[styles.reason, { color: MOMENT_TONES.red.ink }]}>{reason.title}</Text>
            <Text style={cardStyles.sub}>{reason.line}</Text>
          </View>
          <View style={[styles.pair, styles.divided]}>
            <Fact label="Code" value={code || '—'} />
            {d.name ? <Fact label="Player" value={d.name} /> : null}
          </View>
        </View>
      </MomentCard>
    </MomentScreen>
  );
};

const Fact: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={{ flex: 1 }}>
    <CardLabel>{label}</CardLabel>
    <Text style={styles.fact} numberOfLines={2}>{value}</Text>
  </View>
);

const styles = createStyles(() => ({
  name: { fontFamily: fonts.bodyBold, fontSize: 24, color: colors.ink, marginTop: 4 },
  bigTime: { fontFamily: fonts.condensedBlack, fontSize: 40, lineHeight: 44, color: colors.ink, marginTop: 4 },
  reason: { fontFamily: fonts.bodyBold, fontSize: 22, marginTop: 4 },
  aside: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, textAlign: 'right' },
  asideStrong: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  pair: { flexDirection: 'row', gap: space.md },
  divided: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  fact: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink, marginTop: 4 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  footText: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
}));
