import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ArrowLeftRight, Undo2, type LucideIcon } from 'lucide-react-native';
import { colors, currentScheme, DENSE_FONT_SCALE, fonts, radius, space, createStyles, themed } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { ExtraKind } from '../flow';
import { useSettledTap } from '../hooks/useTapGuard';


type KeyTone = 'run' | 'four' | 'six' | 'out' | 'extra';

// Light follows the light scorer design (design/match-moments/light/preview): white keys
// with a hairline, mint 4, lime 6, coral OUT and warm amber extras.
const KEY_LOOK = themed<Record<KeyTone, { bg: string; fg: string; border: string }>>(() => (currentScheme() === 'light'
  ? {
    run: { bg: '#FFFFFF', fg: colors.ink, border: 'rgba(6,20,14,0.10)' },
    four: { bg: '#EEFFC2', fg: '#0F6B3A', border: '#1B8A4B' },
    six: { bg: colors.primary, fg: colors.onAccent, border: colors.primary },
    out: { bg: colors.dangerFill, fg: colors.onAccent, border: colors.dangerFill },
    extra: { bg: '#FFF7E8', fg: '#9A5B00', border: 'rgba(168,100,10,0.28)' },
  }
  : {
    run: { bg: colors.surfaceHigh, fg: colors.ink, border: colors.border },
    four: { bg: colors.mint, fg: colors.accent, border: colors.primaryLine },
    six: { bg: colors.primary, fg: colors.onAccent, border: colors.primary },
    out: { bg: colors.dangerFill, fg: colors.onAccent, border: colors.dangerFill },
    extra: { bg: colors.surface, fg: colors.warning, border: colors.warningLine },
  }));

const Key: React.FC<{ label: string; tone: KeyTone; onPress: () => void; a11y: string; small?: boolean }> = ({ label, tone, onPress, a11y, small }) => {
  useTheme();
  const look = KEY_LOOK[tone];
  return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y}
        onPress={onPress}
        style={({ pressed }) => [styles.key, { backgroundColor: look.bg, borderColor: look.border }, pressed && styles.pressed]}
      >
        <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={[small ? styles.keyTextSmall : styles.keyText, { color: look.fg }]}>{label}</Text>
      </Pressable>
  );
};

const ToolKey: React.FC<{ label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean }> = ({ label, icon: Icon, onPress, disabled }) => {
  useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed, disabled && { opacity: 0.35 }]}
    >
      <Icon size={16} color={colors.inkSoft} strokeWidth={2.4} />
      <Text maxFontSizeMultiplier={DENSE_FONT_SCALE} style={styles.toolText}>{label}</Text>
    </Pressable>
  );
};

/** The scorer's keypad: runs, OUT, extras, then Undo and Swap strike. */
export const ScorePad: React.FC<{
  onRuns: (runs: number) => void;
  onExtra: (kind: ExtraKind) => void;
  onOut: () => void;
  onUndo: () => void;
  onSwap: () => void;
  canUndo: boolean;
  canSwap: boolean;
}> = (props) => {
  useTheme();
  // The pad replaces the player picker under the finger; ignore a double tap carried over from it.
  const settled = useSettledTap('pad');
  const onRuns = settled(props.onRuns);
  const onExtra = settled(props.onExtra);
  const onOut = settled(props.onOut);
  const onUndo = settled(props.onUndo);
  const onSwap = settled(props.onSwap);
  const { canUndo, canSwap } = props;
  return (
    <View style={styles.pad}>
      <View style={styles.row}>
        {[0, 1, 2, 3].map((n) => <Key key={n} label={n === 0 ? '0' : String(n)} tone="run" onPress={() => onRuns(n)} a11y={n === 0 ? 'Dot ball' : `${n} run${n === 1 ? '' : 's'}`} />)}
      </View>
      <View style={styles.row}>
        <Key label="4" tone="four" onPress={() => onRuns(4)} a11y="Four" />
        <Key label="6" tone="six" onPress={() => onRuns(6)} a11y="Six" />
        <Key label="5" tone="run" onPress={() => onRuns(5)} a11y="5 runs" />
        <Key label="Out" tone="out" onPress={onOut} a11y="Wicket" small />
      </View>
      <View style={styles.row}>
        <Key label="Wide" tone="extra" onPress={() => onExtra('wide')} a11y="Wide" small />
        <Key label="No ball" tone="extra" onPress={() => onExtra('noball')} a11y="No ball" small />
        <Key label="Byes" tone="extra" onPress={() => onExtra('bye')} a11y="Byes or leg byes" small />
        <Key label="Drop" tone="extra" onPress={() => onExtra('drop')} a11y="Dropped catch" small />
      </View>
      <View style={styles.row}>
        <ToolKey label="Undo" icon={Undo2} onPress={onUndo} disabled={!canUndo} />
        <ToolKey label="Swap strike" icon={ArrowLeftRight} onPress={onSwap} disabled={!canSwap} />
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  pad: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  key: {
    flex: 1, height: 54, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    // A soft lift for the white keys on the paper page.
    ...(currentScheme() === 'light' ? { shadowColor: '#06140E', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 } : null),
  },
  keyText: { fontFamily: fonts.display, fontSize: 26 },
  keyTextSmall: { fontFamily: fonts.condensedBlack, fontSize: 16, letterSpacing: 1, textTransform: 'uppercase' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  tool: { flex: 1, height: 42, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: currentScheme() === 'light' ? 'rgba(6,20,14,0.22)' : colors.border },
  toolText: { fontFamily: fonts.condensedBlack, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase', color: colors.inkSoft },
}));
