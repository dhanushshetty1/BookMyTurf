/**
 * A full-screen "moment" (design/payment-moments): a status colour that paints the tape along the
 * top, a slanted emblem, a chip and the full stop after a big headline; a short line, a card,
 * and the actions pinned to the bottom. Payment results, check-in, moves, call-offs and refunds
 * all use it. Built from the app's own palette and fonts. The website has the same frame
 * (client/src/components/booking/moments/MomentScreen.tsx).
 */
import React from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Pattern, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { Check, X, type LucideIcon } from 'lucide-react-native';
import type { TrackStep } from '../../../utils/bookingMoments';
import { IconButton, SlantBg } from '../../ui';
import { colors, createStyles, currentScheme, fonts, radius, space, themed } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

export type MomentTone = 'volt' | 'red' | 'amber' | 'orange' | 'grey' | 'cyan';

// Bright fills stay the same in both themes (dark text sits on them); `ink` is the colour as
// text and lines, darkened on paper so it stays readable (design/payment-moments/README.md).
export const MOMENT_TONES = themed(() => {
  const light = currentScheme() === 'light';
  return {
    volt: { fill: colors.primary, ink: colors.accent },
    red: { fill: colors.dangerFill, ink: colors.danger },
    amber: { fill: '#FFB547', ink: colors.warning },
    orange: { fill: '#FF8A1F', ink: light ? '#B24A00' : '#FF8A1F' },
    grey: { fill: light ? '#DDE3DA' : '#E6E9DF', ink: light ? '#3F4A43' : colors.inkSoft },
    cyan: { fill: '#38E1FF', ink: light ? '#00708A' : '#38E1FF' },
  } satisfies Record<MomentTone, { fill: string; ink: string }>;
});

export type MomentAction = { label: string; icon?: LucideIcon; onPress: () => void; loading?: boolean; loadingLabel?: string };

type Props = {
  visible?: boolean;
  tone: MomentTone;
  icon: LucideIcon;
  /** The big outlined word behind the emblem. */
  ghost: string;
  chip: string;
  /** The headline, without its full stop. */
  title: string;
  body?: string;
  /**
   * Paint the whole top of the screen in the status colour, for a result read at arm's length
   * (the gate scans, design/gate-and-account-moments 29–32).
   */
  flood?: boolean;
  /** Leave out for a screen that can't be closed (an update the app needs): no close button. */
  onClose?: () => void;
  /** A small tag beside the wordmark ("OWNER"). */
  badge?: string;
  /** A line at the top right instead of the close button ("Retrying…", "You're on 1.0.0"). */
  status?: { text: string; dot?: string };
  primary: MomentAction;
  secondary?: MomentAction[];
  /** The card under the words. */
  children?: React.ReactNode;
};

const noop = () => undefined;

export const MomentScreen: React.FC<Props> = ({ visible = true, tone: toneName, icon: Icon, ghost, chip, title, body, flood = false, onClose, badge, status, primary, secondary = [], children }) => {
  useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const tone = MOMENT_TONES[toneName];
  const small = height < 700;
  const headline = small ? 56 : 70;
  const emblem = small ? 56 : 80;
  const light = currentScheme() === 'light';
  // The main button: the status colour in dark, ink on paper (as in the light designs).
  const cta = light ? { bg: colors.ink, fg: colors.bg } : { bg: tone.fill, fg: colors.onAccent };
  const PrimaryIcon = primary.icon;
  const onFill = colors.onAccent;

  /** The status tape along the top. */
  const tape = (color: string, id: string) => (
    <Svg height={6} width="100%" accessible={false}>
      <Defs>
        <Pattern id={id} width={16} height={6} patternUnits="userSpaceOnUse">
          <Polygon points="0,6 6,0 14,0 8,6" fill={color} />
        </Pattern>
      </Defs>
      <Rect width="100%" height={6} fill={`url(#${id})`} />
    </Svg>
  );

  /** The wordmark (and a badge), with the close button or a status line on the right. */
  const header = (onTone: boolean) => (
    <View style={[styles.header, small && { height: 56 }]}>
      <View style={styles.brand} accessibilityRole="header" accessibilityLabel="TurfArena">
        <View style={[styles.brandMark, { backgroundColor: onTone ? onFill : light ? colors.ink : colors.primary }]} />
        <Text style={[styles.brandText, onTone && { color: onFill }]}>TURF ARENA</Text>
        {badge ? <View style={[styles.badge, onTone && { borderColor: onFill }]}><Text style={[styles.badgeText, onTone && { color: onFill }]}>{badge}</Text></View> : null}
      </View>
      {status ? (
        <View style={styles.status} accessibilityLiveRegion="polite">
          {status.dot ? <View style={[styles.statusDot, { backgroundColor: status.dot }]} /> : null}
          <Text style={[styles.statusText, onTone && { color: onFill }]}>{status.text}</Text>
        </View>
      ) : onClose ? (
        onTone
          ? <IconButton icon={X} label="Close" onPress={onClose} bg="rgba(0,0,0,0.12)" color={onFill} size={44} />
          : <IconButton icon={X} label="Close" onPress={onClose} bg={colors.surface} size={44} />
      ) : null}
    </View>
  );

  /** Ghost word, emblem, chip, the headline with its full stop, and the short line. */
  const hero = (onTone: boolean) => (
    <>
      {!small ? (
        <Svg pointerEvents="none" style={styles.ghost} width={640} height={170} accessible={false}>
          <SvgText x={0} y={140} fontFamily={fonts.condensedBlack} fontSize={150} fill="none" stroke={onTone ? 'rgba(0,0,0,0.16)' : colors.border} strokeWidth={1}>{ghost}</SvgText>
        </Svg>
      ) : null}

      {/* Emblem: a slanted square in the status colour with a gap ring (dark on a flood) */}
      <View style={[styles.emblemRing, { width: emblem + 14, height: emblem + 14, borderColor: onTone ? onFill : light ? colors.ink : tone.fill, marginTop: small ? space.sm : onTone ? space.md : space.xl }]}>
        <View style={[styles.emblem, { backgroundColor: onTone ? onFill : tone.fill }]}>
          <View style={styles.unskew}><Icon size={small ? 28 : 40} color={onTone ? tone.fill : colors.onAccent} strokeWidth={2.6} /></View>
        </View>
      </View>

      <View style={[styles.chip, onTone && { backgroundColor: onFill, borderColor: onFill }]}>
        <View style={[styles.chipDot, { backgroundColor: onTone ? tone.fill : tone.ink }]} />
        <Text style={[styles.chipText, { color: onTone ? tone.fill : tone.ink }]}>{chip}</Text>
      </View>

      <Text accessibilityRole="header" style={[styles.headline, { fontSize: headline, lineHeight: headline * 1.02 }, onTone && { color: onFill }]}>
        {title}<Text style={{ color: onTone ? onFill : tone.ink }}>.</Text>
      </Text>
      {!onTone && body ? <Text style={styles.body}>{body}</Text> : null}
    </>
  );

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose ?? noop}>
      <View style={[styles.page, !flood && { paddingTop: insets.top }]}>
        {flood ? (
          // The result in the status colour, edge to edge; dark words on it in both themes.
          <View style={{ backgroundColor: tone.fill, paddingTop: insets.top }}>
            {tape(colors.onAccent, 'momentTapeFlood')}
            {header(true)}
            <View style={styles.floodHero}>{hero(true)}</View>
          </View>
        ) : (
          <>
            {tape(tone.fill, 'momentTape')}
            {header(false)}
          </>
        )}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scroll, flood && { paddingTop: small ? space.md : space.xl }]} showsVerticalScrollIndicator={false}>
          {flood ? (body ? <Text style={[styles.body, { marginTop: 0, marginBottom: space.md }]}>{body}</Text> : null) : hero(false)}
          {children ? <View style={{ marginTop: flood ? 0 : small ? space.md : space.xl }}>{children}</View> : null}
        </ScrollView>

        {/* Actions, pinned to the bottom */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }, small && styles.footerSmall]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={primary.label}
            accessibilityState={{ busy: primary.loading, disabled: primary.loading }}
            disabled={primary.loading}
            onPress={primary.onPress}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed, primary.loading && { opacity: 0.6 }]}
          >
            <SlantBg color={cta.bg} radius={2} style={styles.ctaShape} />
            <Text style={[styles.ctaText, { color: cta.fg }]} numberOfLines={1}>{primary.loading ? primary.loadingLabel || 'One moment…' : primary.label}</Text>
            {PrimaryIcon && !primary.loading ? <PrimaryIcon size={20} color={cta.fg} strokeWidth={2.6} /> : null}
          </Pressable>
          {secondary.length ? (
            <View style={styles.secondaryRow}>
              {secondary.map(({ label, icon: SecondaryIcon, onPress }) => (
                <Pressable key={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
                  <SlantBg color={colors.surfaceHigh} radius={2} style={styles.secondaryShape} />
                  {SecondaryIcon ? <SecondaryIcon size={16} color={colors.ink} /> : null}
                  <Text style={styles.secondaryText} numberOfLines={1}>{label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

/* ---------- Card pieces shared by the moments ---------- */

export const MomentCard: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ children, style }) => {
  useTheme();
  return <View style={[cardStyles.card, style]}>{children}</View>;
};

/** Small uppercase label over a value. */
export const CardLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => <Text style={cardStyles.label}>{children}</Text>;

/** A big condensed number (money, a countdown). */
export const BigNumber: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => (
  <Text style={[cardStyles.bigNumber, color ? { color } : null]}>{children}</Text>
);

export const CardNote: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => (
  <Text style={[cardStyles.cardNote, color ? { color } : null]}>{children}</Text>
);

/** An icon, a line in bold and a quieter line. */
export const InfoRow: React.FC<{ icon: LucideIcon; title: string; text: string; last?: boolean }> = ({ icon: Icon, title, text, last }) => (
  <View style={[cardStyles.infoRow, !last && cardStyles.infoRowLine]}>
    <Icon size={18} color={colors.accent} />
    <View style={{ flex: 1 }}>
      <Text style={cardStyles.infoTitle}>{title}</Text>
      <Text style={cardStyles.sub}>{text}</Text>
    </View>
  </View>
);

/** A ticket's dashed tear line with a notch at each side. */
export const TicketTear: React.FC = () => (
  <View style={cardStyles.tear}>
    <View style={cardStyles.tearLine} />
    <View style={[cardStyles.notch, { left: -11 }]} />
    <View style={[cardStyles.notch, { right: -11 }]} />
  </View>
);

/** Three slanted bars with words under them; the first `done` are in the status colour. */
export const Steps: React.FC<{ steps: string[]; done: number; fill: string }> = ({ steps, done, fill }) => (
  <View style={cardStyles.steps}>
    {steps.map((step, i) => (
      <View key={step} style={{ flex: 1, gap: 6 }}>
        <View style={[cardStyles.stepBar, { backgroundColor: i < done ? fill : colors.border }]} />
        <Text style={cardStyles.stepText}>{step}</Text>
      </View>
    ))}
  </View>
);

/** A step list down the card (refund tracking): done steps ticked, the current one ringed. */
export const Timeline: React.FC<{ steps: TrackStep[]; ink: string }> = ({ steps, ink }) => (
  <View accessibilityRole="list">
    {steps.map((step, i) => {
      const last = i === steps.length - 1;
      return (
        <View key={step.label} style={cardStyles.trackRow} accessible accessibilityLabel={`${step.label}, ${step.state === 'done' ? 'done' : step.state === 'now' ? 'now' : 'next'}. ${step.detail}`}>
          <View style={cardStyles.trackRail}>
            <View style={[
              cardStyles.trackDot,
              step.state === 'done' && { backgroundColor: ink, borderColor: ink },
              step.state === 'now' && { borderColor: ink, borderWidth: 2 },
            ]}>
              {step.state === 'done' ? <Check size={12} color={colors.bg} strokeWidth={3.5} /> : step.state === 'now' ? <View style={[cardStyles.trackInner, { backgroundColor: ink }]} /> : null}
            </View>
            {!last ? <View style={[cardStyles.trackLine, step.state === 'done' && { backgroundColor: ink }]} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: last ? 0 : 12 }}>
            <Text style={[cardStyles.infoTitle, step.state === 'now' && { color: ink }, step.state === 'next' && { color: colors.muted }]}>{step.label}</Text>
            <Text style={[cardStyles.sub, { marginTop: 1 }]}>{step.detail}</Text>
          </View>
        </View>
      );
    })}
  </View>
);

export const cardStyles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, overflow: 'hidden' },
  pad: { paddingHorizontal: 18, paddingVertical: 16, gap: 14 },
  label: { fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.muted },
  bigNumber: { fontFamily: fonts.condensedItalic, fontSize: 32, color: colors.ink, marginTop: 4 },
  title: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink },
  sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 3 },
  value: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  cardNote: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  infoRow: { flexDirection: 'row', gap: space.md, paddingHorizontal: 18, paddingVertical: 14 },
  infoRowLine: { borderBottomWidth: 1, borderBottomColor: colors.border },
  infoTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  tear: { height: 20, justifyContent: 'center' },
  tearLine: { marginHorizontal: 18, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border },
  notch: { position: 'absolute', top: 0, width: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  steps: { flexDirection: 'row', gap: space.sm },
  stepBar: { height: 4, borderRadius: 2, transform: [{ skewX: '-12deg' }] },
  stepText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.inkSoft },
  badge: { height: 24, paddingHorizontal: 8, borderRadius: 4, justifyContent: 'center', backgroundColor: colors.primary },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.onAccent },
  codeChip: { marginTop: 4, height: 32, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, flexDirection: 'row', alignItems: 'center', gap: 6 },
  codeText: { fontFamily: fonts.bodyBold, fontSize: 14, letterSpacing: 0.6, color: colors.ink },
  struck: { textDecorationLine: 'line-through', color: colors.muted },
  trackRow: { flexDirection: 'row', gap: space.md },
  trackRail: { width: 20, alignItems: 'center' },
  trackDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  trackInner: { width: 8, height: 8, borderRadius: 4 },
  trackLine: { flex: 1, width: 2, minHeight: 14, backgroundColor: colors.border, marginVertical: 2 },
  lineItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
}));

// The parallelogram buttons are inset by their slant so the corners line up with the cards.
const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: colors.bg },
  header: { height: 64, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  brandMark: { width: 16, height: 16, transform: [{ skewX: '-14deg' }] },
  brandText: { fontFamily: fonts.condensedItalic, fontSize: 20, letterSpacing: 1.2, color: colors.ink },
  badge: { marginLeft: 4, paddingHorizontal: 6, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 1.2, color: colors.muted },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted },
  scroll: { paddingHorizontal: 20, paddingBottom: space.lg },
  floodHero: { paddingHorizontal: 20, paddingBottom: space.xl, overflow: 'hidden' },
  ghost: { position: 'absolute', top: 18, left: 96, opacity: 0.9 },
  emblemRing: { borderWidth: 1, borderRadius: 10, padding: 6, marginLeft: 10, transform: [{ skewX: '-10deg' }] },
  emblem: { flex: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  unskew: { transform: [{ skewX: '10deg' }] },
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, minHeight: 26, paddingHorizontal: 10, marginTop: space.lg, borderRadius: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipDot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 1.3, textTransform: 'uppercase', flexShrink: 1 },
  headline: { fontFamily: fonts.condensedBlack, textTransform: 'uppercase', color: colors.ink, marginTop: space.md, includeFontPadding: false },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft, marginTop: space.sm },
  footer: { paddingHorizontal: 20, paddingTop: space.md, gap: 10 },
  footerSmall: { borderTopWidth: 1, borderTopColor: colors.border },
  cta: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaShape: { left: 6, right: 6 },
  ctaText: { fontFamily: fonts.condensedItalic, fontSize: 21, letterSpacing: 1.2, textTransform: 'uppercase' },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondary: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  secondaryShape: { left: 5, right: 5 },
  secondaryText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
}));
