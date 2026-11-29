import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Switch,
  Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AlertCircle, ArrowLeft, Calendar, CheckCircle2, ChevronDown, Clock, Minus, Plus, X, type LucideIcon } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { antonTrim, colors, fonts, glow, radius, SLANT, space, type, createStyles, themed, currentScheme } from './theme';
import { useTheme } from './useTheme';
import { formatDate, formatTime, hhmmToLocalDate, keyToLocalDate, localDateToKey, localTimeToHHmm } from '../../utils/format';


/* ---------- Splash-signature pieces ---------- */

/** Parallelogram background (−12° slant) behind upright content. */
export const SlantBg: React.FC<{ color: string; borderColor?: string; radius?: number; style?: StyleProp<ViewStyle> }> = ({ color, borderColor, radius: r = 4, style }) => {
  useTheme();
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color, borderRadius: r, transform: [{ skewX: SLANT }] }, borderColor ? { borderWidth: 1.5, borderColor } : null, style]}
    />
  );
};

/** Radial deep-green glow behind the top of a screen, as on the splash. */
export const GlowBackground: React.FC<{ height?: number }> = ({ height = 520 }) => {
  useTheme();
  return (
    <Svg pointerEvents="none" width="100%" height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="screenGlow" cx="50%" cy="0%" rx="95%" ry="70%">
          <Stop offset="0" stopColor={colors.deep} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.deep} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height={height} fill="url(#screenGlow)" />
    </Svg>
  );
};

/** Slanted Anton headline. */
export const Display: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number }> = ({ children, size = 40, color = colors.ink, style, numberOfLines }) => {
  useTheme();
  return (
    // Outer view trims Anton's empty line box (see antonTrim); the Text keeps its
    // natural height so glyphs are never clipped. Caller margins still apply.
    <View style={antonTrim(size)}>
      <Text
        numberOfLines={numberOfLines}
        style={[type.display, { fontSize: size, color, transform: [{ skewX: SLANT }] }, style]}
      >
        {children}
      </Text>
    </View>
  );
};

/** Lime underline slash from the splash wordmark. */
export const Slash: React.FC<{ width?: number; color?: string; style?: StyleProp<ViewStyle> }> = ({ width = 56, color = colors.accent, style }) => {
  useTheme();
  return (
    <View style={[{ width, height: 4, backgroundColor: color, transform: [{ skewX: SLANT }] }, style]} />
  );
};

/** Eyebrow + slanted title + optional subtitle. */
export const ScreenTitle: React.FC<{ eyebrow?: string; title: string; subtitle?: string; right?: React.ReactNode; size?: number; style?: StyleProp<ViewStyle> }> = ({ eyebrow, title, subtitle, right, size = 34, style }) => {
  useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginBottom: space.lg }, style]}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={type.eyebrow}>{eyebrow}</Text> : null}
        <Display size={size} style={{ marginTop: 4, marginLeft: 3 }}>{title}</Display>
        <Slash style={{ marginTop: 8, marginLeft: 4 }} />
        {subtitle ? <Text style={[type.body, { marginTop: space.md }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
};

export type SummaryStripItem = { label: string; value: React.ReactNode; accent?: boolean; live?: boolean };

/** One card with evenly divided metrics (Home "venues / courts / open slots", owner "at a glance"). */
export const SummaryStrip: React.FC<{ items: SummaryStripItem[]; style?: StyleProp<ViewStyle> }> = ({ items, style }) => {
  useTheme();
  return (
    <View style={[styles.summary, style]}>
      {items.map((item, i) => (
        <React.Fragment key={item.label}>
          {i > 0 ? <View style={styles.summaryDivider} /> : null}
          <View style={styles.summaryItem}>
            <View style={styles.summaryValueRow}>
              {/* A quiet "live" dot instead of a badge, so labels never wrap or collide. */}
              {item.live ? <View style={styles.liveDot} accessibilityLabel="Live" /> : null}
              <Text style={[styles.summaryValue, item.accent && { color: colors.accent }]}>{item.value}</Text>
            </View>
            <Text style={[type.label, { textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{item.label}</Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
};

export const StatTile: React.FC<{ label: string; value: React.ReactNode; icon?: LucideIcon; accent?: boolean; style?: StyleProp<ViewStyle> }> = ({ label, value, icon: Icon, accent, style }) => {
  useTheme();
  return (
    <View style={[styles.stat, accent && { borderColor: colors.primaryLine }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {Icon ? <Icon size={14} color={accent ? colors.accent : colors.muted} /> : null}
        <Text style={type.label}>{label}</Text>
      </View>
      <Text style={[type.number, { fontSize: 30, marginTop: 4, color: accent ? colors.accent : colors.ink }]}>{value}</Text>
    </View>
  );
};

/* ---------- Layout ---------- */

export const Screen: React.FC<{
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  glow?: boolean;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement<any>;
  footer?: React.ReactNode;
}> = ({ children, scroll = true, padded = true, glow: showGlow = true, edges = ['top'], contentStyle, refreshControl, footer }) => {
  useTheme();
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {showGlow ? <GlowBackground /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[padded && styles.padded, { paddingBottom: 48 }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, padded && styles.padded, contentStyle]}>{children}</View>
        )}
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export const Card: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; accent?: boolean }> = ({ children, style, accent }) => {
  useTheme();
  return (
    <View style={[styles.card, accent && { borderColor: colors.primaryLine }, style]}>{children}</View>
  );
};

export const Row: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }> = ({ children, style, gap = space.sm }) => {
  useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
  );
};

/** Section heading inside a screen: small eyebrow + Anton title + optional action. */
export const SectionHeader: React.FC<{ eyebrow?: string; title: string; subtitle?: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ eyebrow, title, subtitle, right, style }) => {
  useTheme();
  return (
    <View style={[{ marginBottom: space.md, flexDirection: 'row', alignItems: 'flex-end', gap: space.md }, style]}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={type.eyebrow}>{eyebrow}</Text> : null}
        <Text style={[type.h2, { marginTop: 2 }]}>{title}</Text>
        {subtitle ? <Text style={[type.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
};

/* ---------- Buttons ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark';

const buttonPalette = themed<Record<ButtonVariant, { bg: string; fg: string; border?: string }>>(() => ({
  primary: { bg: colors.primary, fg: colors.onAccent },
  dark: { bg: colors.surfaceHigh, fg: colors.ink, border: colors.border },
  secondary: { bg: 'transparent', fg: colors.ink, border: colors.outline },
  ghost: { bg: 'transparent', fg: colors.accent },
  danger: { bg: colors.dangerBg, fg: colors.danger, border: colors.dangerLine },
}));

export const Button: React.FC<{
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}> = ({ title, onPress, variant = 'primary', icon: Icon, iconRight: IconRight, loading, disabled, small, style, accessibilityLabel }) => {
  useTheme();
  const palette = buttonPalette[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        isDisabled && { opacity: 0.45 },
        style,
      ]}
    >
      {/* Inset the slanted shape by its skew offset so its corners line up with inputs and cards. */}
      {variant !== 'ghost' ? <SlantBg color={palette.bg} borderColor={palette.border} style={[small ? styles.slantInsetSmall : styles.slantInset, variant === 'primary' && !isDisabled && glow]} /> : null}
      {loading ? <ActivityIndicator color={palette.fg} size="small" /> : Icon ? <Icon size={small ? 15 : 18} color={palette.fg} strokeWidth={2.4} /> : null}
      <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: palette.fg }]} numberOfLines={1}>{title}</Text>
      {IconRight && !loading ? <IconRight size={small ? 15 : 18} color={palette.fg} strokeWidth={2.4} /> : null}
    </Pressable>
  );
};

export const IconButton: React.FC<{ icon: LucideIcon; onPress: () => void; label: string; color?: string; bg?: string; size?: number; disabled?: boolean }> = ({ icon: Icon, onPress, label, color = colors.ink, bg = colors.iconBg, size = 42, disabled }) => {
  useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.iconButton, { width: size, height: size, backgroundColor: bg }, pressed && { opacity: 0.7 }, disabled && { opacity: 0.4 }]}
    >
      <Icon size={size * 0.44} color={color} strokeWidth={2.2} />
    </Pressable>
  );
};

/**
 * Back control for pushed screens (login, register, owner forms): the same round
 * button as the turf page, replacing the system header so every screen shares one look.
 * Modal screens show a close (X) icon instead of a back arrow.
 */
export const TopBar: React.FC<{ modal?: boolean; right?: React.ReactNode }> = ({ modal, right }) => {
  useTheme();
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={styles.topBar}>
      <IconButton icon={modal ? X : ArrowLeft} label={modal ? 'Close' : 'Go back'} onPress={goBack} bg={colors.surfaceHigh} />
      {right}
    </View>
  );
};

export const LinkText: React.FC<{ children: React.ReactNode; onPress: () => void; style?: StyleProp<TextStyle> }> = ({ children, onPress, style }) => {
  useTheme();
  return (
    <Text accessibilityRole="link" onPress={onPress} style={[{ color: colors.accent, fontFamily: fonts.bodyBold }, style]}>{children}</Text>
  );
};

/* ---------- Inputs ---------- */

export const Field: React.FC<{ label?: string; hint?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ label, hint, children, style }) => {
  useTheme();
  return (
    <View style={[{ marginBottom: space.md }, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
      {hint ? <Text style={[type.small, { marginTop: 5 }]}>{hint}</Text> : null}
    </View>
  );
};

export const Input: React.FC<TextInputProps & { label?: string; icon?: LucideIcon; hint?: string; containerStyle?: StyleProp<ViewStyle> }> = ({ label, icon: Icon, hint, containerStyle, style, multiline, ...props }) => {
  useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <Field label={label} hint={hint} style={containerStyle}>
      <View style={[styles.inputShell, focused && styles.inputFocused, multiline && { alignItems: 'flex-start', minHeight: 100 }]}>
        {Icon ? <Icon size={18} color={focused ? colors.accent : colors.muted} style={multiline ? { marginTop: 13 } : undefined} /> : null}
        <TextInput
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          keyboardAppearance={currentScheme()}
          {...props}
          multiline={multiline}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, multiline && { textAlignVertical: 'top', paddingTop: 13 }, style]}
        />
      </View>
    </Field>
  );
};

export const AppSwitch: React.FC<React.ComponentProps<typeof Switch>> = (props) => {
  useTheme();
  return (
    <Switch trackColor={{ true: colors.primary, false: colors.border }} thumbColor={props.value ? colors.onAccent : colors.inkSoft} ios_backgroundColor={colors.border} {...props} />
  );
};

export const ToggleRow: React.FC<{ label: string; description?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }> = ({ label, description, value, onChange, disabled }) => {
  useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{label}</Text>
        {description ? <Text style={type.small}>{description}</Text> : null}
      </View>
      <AppSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </View>
  );
};

/** A whole number picked with − / + buttons (overs, counts). */
export const Stepper: React.FC<{ label: string; hint?: string; value: number; min: number; max: number; onChange: (value: number) => void }> = ({ label, hint, value, min, max, onChange }) => {
  useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{label}</Text>
        {hint ? <Text style={type.small}>{hint}</Text> : null}
      </View>
      <IconButton icon={Minus} label={`Fewer ${label.toLowerCase()}`} onPress={() => onChange(Math.max(min, value - 1))} disabled={value <= min} bg={colors.surface} size={38} />
      <Text style={styles.stepperValue} accessibilityLiveRegion="polite">{value}</Text>
      <IconButton icon={Plus} label={`More ${label.toLowerCase()}`} onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} bg={colors.surface} size={38} />
    </View>
  );
};

/** Dropdown rendered as a bottom sheet list. */
export function Select<T extends string | number>({ label, value, options, onChange, placeholder = 'Select…', disabled }: {
  label?: string;
  value: T | '' | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Field label={label}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${selected?.label || placeholder}` : selected?.label || placeholder}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[styles.inputShell, disabled && { opacity: 0.5 }]}
      >
        <Text style={[styles.input, styles.inputText, !selected && { color: colors.placeholder }]} numberOfLines={1}>{selected?.label || placeholder}</Text>
        <ChevronDown size={18} color={colors.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label || 'Select'}>
        {options.length === 0 ? <Text style={[type.small, { padding: space.lg }]}>No options available.</Text> : options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={String(option.value)}
              onPress={() => { onChange(option.value); setOpen(false); }}
              style={({ pressed }) => [styles.option, active && { backgroundColor: colors.mint, borderColor: colors.primaryLine }, pressed && { opacity: 0.7 }]}
            >
              <Text style={[type.body, { color: active ? colors.accent : colors.ink, fontFamily: active ? fonts.bodySemi : fonts.body }]}>{option.label}</Text>
              {active ? <CheckCircle2 size={18} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </Field>
  );
}

/** Native date picker. Value and onChange use "YYYY-MM-DD". */
export const DateField: React.FC<{ label?: string; value: string; onChange: (key: string) => void; minimumDate?: Date; placeholder?: string; style?: StyleProp<ViewStyle> }> = ({ label, value, onChange, minimumDate, placeholder = 'Pick a date', style }) => {
  useTheme();
  return (
    <PickerField
      label={label}
      style={style}
      icon={Calendar}
      display={value ? formatDate(value) : ''}
      placeholder={placeholder}
      mode="date"
      initial={value ? keyToLocalDate(value) : new Date()}
      minimumDate={minimumDate}
      onPick={(d) => onChange(localDateToKey(d))}
    />
  );
};

/** Native time picker. Value and onChange use "HH:mm". */
export const TimeField: React.FC<{ label?: string; value: string; onChange: (hhmm: string) => void; placeholder?: string; style?: StyleProp<ViewStyle> }> = ({ label, value, onChange, placeholder = 'Pick a time', style }) => {
  useTheme();
  return (
    <PickerField
      label={label}
      style={style}
      icon={Clock}
      display={value ? formatTime(value) : ''}
      placeholder={placeholder}
      mode="time"
      initial={hhmmToLocalDate(value)}
      onPick={(d) => onChange(localTimeToHHmm(d))}
    />
  );
};

const PickerField: React.FC<{
  label?: string; display: string; placeholder: string; mode: 'date' | 'time'; initial: Date; minimumDate?: Date;
  onPick: (date: Date) => void; icon: LucideIcon; style?: StyleProp<ViewStyle>;
}> = ({ label, display, placeholder, mode, initial, minimumDate, onPick, icon: Icon, style }) => {
  useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initial);

  // Android shows a dialog: a picked value commits immediately. iOS shows an inline
  // spinner in a sheet: values update the draft until "Done" is pressed.
  const handleValueChange = (_event: unknown, date: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
      onPick(date);
      return;
    }
    setDraft(date);
  };

  return (
    <Field label={label} style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label || mode}: ${display || placeholder}`}
        onPress={() => { setDraft(initial); setOpen(true); }}
        style={styles.inputShell}
      >
        <Icon size={18} color={colors.muted} />
        <Text style={[styles.input, styles.inputText, !display && { color: colors.placeholder }]}>{display || placeholder}</Text>
      </Pressable>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker value={initial} mode={mode} minimumDate={minimumDate} onValueChange={handleValueChange} onDismiss={() => setOpen(false)} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Sheet visible={open} onClose={() => setOpen(false)} title={label || (mode === 'date' ? 'Select date' : 'Select time')}>
          <DateTimePicker value={draft} mode={mode} display="spinner" themeVariant="dark" textColor={colors.ink} minimumDate={minimumDate} onValueChange={handleValueChange} style={{ alignSelf: 'stretch' }} />
          <Button title="Done" onPress={() => { onPick(draft); setOpen(false); }} style={{ marginTop: space.md }} />
        </Sheet>
      ) : null}
    </Field>
  );
};

/* ---------- Chips, badges, segmented ---------- */

export const Chip: React.FC<{ label: string; active?: boolean; onPress?: () => void; icon?: LucideIcon; style?: StyleProp<ViewStyle> }> = ({ label, active, onPress, icon: Icon, style }) => {
  useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={onPress ? { selected: active } : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.8 }, style]}
    >
      <SlantBg color={active ? colors.primary : colors.surfaceHigh} borderColor={active ? undefined : colors.border} />
      {Icon ? <Icon size={14} color={active ? colors.onAccent : colors.accent} strokeWidth={2.4} /> : null}
      <Text style={[styles.chipText, active && { color: colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
};

type Tone = 'success' | 'danger' | 'warning' | 'neutral' | 'info' | 'live' | 'primary' | 'photo';
const tones = themed<Record<Tone, { bg: string; fg: string }>>(() => ({
  success: { bg: colors.mint, fg: colors.accent },
  danger: { bg: colors.dangerBg, fg: colors.danger },
  warning: { bg: colors.warningBg, fg: colors.warning },
  info: { bg: colors.infoBg, fg: colors.info },
  neutral: { bg: colors.neutralBg, fg: colors.inkSoft },
  live: { bg: colors.blaze, fg: colors.onAccent },
  // Solid lime: positive status that must stay legible on top of photos.
  primary: { bg: colors.primary, fg: colors.onAccent },
  photo: { bg: colors.photoChip, fg: colors.onPhoto }, // on a photo, either theme
}));

/** Slanted tag, like the splash LIVE tag. */
export const Badge: React.FC<{ label: string; tone?: Tone; style?: StyleProp<ViewStyle> }> = ({ label, tone = 'neutral', style }) => {
  useTheme();
  return (
    <View style={[styles.badge, style]}>
      <SlantBg color={tones[tone].bg} radius={3} />
      <Text style={[styles.badgeText, { color: tones[tone].fg }]}>{label}</Text>
    </View>
  );
};

const TURF_STATUS_LABELS: Record<string, string> = { ACTIVE: 'Open for booking', MAINTENANCE: 'Under maintenance', INACTIVE: 'Closed' };

/** Turf availability tag shared by the player turf page and the owner console. */
export const TurfStatusBadge: React.FC<{ status?: string; style?: StyleProp<ViewStyle> }> = ({ status, style }) => {
  useTheme();
  return (
    <Badge
      label={TURF_STATUS_LABELS[status || ''] || String(status || 'Unknown').replace(/_/g, ' ')}
      tone={status === 'ACTIVE' ? 'primary' : status === 'INACTIVE' ? 'danger' : 'warning'}
      style={style}
    />
  );
};

export const statusTone = (status?: string): Tone => {
  if (!status) return 'neutral';
  if (['CONFIRMED', 'ACTIVE', 'SUCCESS', 'COMPLETED', 'AVAILABLE'].includes(status)) return 'success';
  if (['CANCELLED', 'FAILED', 'REJECTED', 'INACTIVE', 'BLOCKED'].includes(status)) return 'danger';
  if (['PENDING', 'INVITING', 'MAINTENANCE', 'PARTIALLY_BOOKED'].includes(status)) return 'warning';
  if (['INVITED', 'BOOKED'].includes(status)) return 'info';
  return 'neutral';
};

export function Segmented<T extends string>({ options, value, onChange, style }: {
  options: { value: T; label: string; sublabel?: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  useTheme();
  return (
      <View style={[styles.segmented, style]} accessibilityRole="tablist">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(option.value)}
              style={styles.segment}
            >
              {active ? <SlantBg color={colors.primary} /> : null}
              <Text style={[styles.segmentText, active && { color: colors.onAccent }]}>{option.label}</Text>
              {option.sublabel ? <Text style={[type.small, { fontSize: 12 }, active && { color: colors.onAccent }]}>{option.sublabel}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    );
}

/* ---------- Feedback ---------- */

export const Alert: React.FC<{ message?: string | null; tone?: 'error' | 'success' | 'info'; style?: StyleProp<ViewStyle> }> = ({ message, tone = 'error', style }) => {
  useTheme();
  if (!message) return null;
  const palette = tone === 'error' ? tones.danger : tone === 'success' ? tones.success : tones.info;
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <View accessibilityRole="alert" style={[styles.alert, { backgroundColor: palette.bg, borderLeftColor: palette.fg }, style]}>
      <Icon size={18} color={palette.fg} />
      <Text style={{ flex: 1, color: palette.fg, fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20 }}>{message}</Text>
    </View>
  );
};

export const Loader: React.FC<{ message?: string; style?: StyleProp<ViewStyle> }> = ({ message, style }) => {
  useTheme();
  return (
    <View style={[{ padding: space.xxl, alignItems: 'center', gap: space.md }, style]}>
      <ActivityIndicator color={colors.accent} size="large" />
      {message ? <Text style={[type.label, { color: colors.inkSoft }]}>{message}</Text> : null}
    </View>
  );
};

export const EmptyState: React.FC<{ icon?: LucideIcon; title: string; message?: string; action?: React.ReactNode }> = ({ icon: Icon, title, message, action }) => {
  useTheme();
  return (
    <View style={styles.empty}>
      {Icon ? <View style={styles.emptyIcon}><Icon size={28} color={colors.accent} /></View> : null}
      <Text style={[type.h2, { textAlign: 'center', fontSize: 20 }]}>{title}</Text>
      {message ? <Text style={[type.body, { textAlign: 'center', marginTop: 6 }]}>{message}</Text> : null}
      {action ? <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
};

/* ---------- Overlays ---------- */

/** Drag the sheet down this far (or flick it) to close it. */
const SHEET_CLOSE_DISTANCE = 110;
const SHEET_CLOSE_VELOCITY = 1.1;

/**
 * Bottom sheet modal. When `dismissable`, it closes from the ✗ in its top-right corner, the
 * backdrop, the back button, or by dragging its handle / header down.
 */
export const Sheet: React.FC<{ visible: boolean; onClose: () => void; title?: string; subtitle?: string; children: React.ReactNode; full?: boolean; footer?: React.ReactNode; dismissable?: boolean }> = ({ visible, onClose, title, subtitle, children, full, footer, dismissable = true }) => {
  useTheme();
  const insets = useSafeAreaInsets();
  const [drag] = useState(() => new Animated.Value(0));
  // The pan handlers are made once; they read the latest props through these refs.
  const onCloseRef = useRef(onClose);
  const dismissableRef = useRef(dismissable);
  useEffect(() => {
    onCloseRef.current = onClose;
    dismissableRef.current = dismissable;
  });
  // Every time the sheet opens it starts in place (a swipe may have left it below).
  useEffect(() => { if (visible) drag.setValue(0); }, [visible, drag]);

  // Made once so a drag in progress survives re-renders (a new responder would reset it).
  // eslint-disable-next-line react-hooks/refs -- the refs are read only during a gesture, never while rendering
  const [pan] = useState(() => {
    const settle = () => Animated.spring(drag, { toValue: 0, bounciness: 4, useNativeDriver: false }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => dismissableRef.current && g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > SHEET_CLOSE_DISTANCE || g.vy > SHEET_CLOSE_VELOCITY) {
          Animated.timing(drag, { toValue: 900, duration: 180, useNativeDriver: false }).start(() => onCloseRef.current());
        } else settle();
      },
      onPanResponderTerminate: settle,
    });
  });

  const close = () => { if (dismissable) onClose(); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <Animated.View style={[styles.sheet, full && { height: '92%' }, { paddingBottom: Math.max(insets.bottom, space.lg), transform: [{ translateY: drag }] }]}>
          {/* Drag zone: the handle and the header. */}
          <View {...pan.panHandlers} style={!title && dismissable ? styles.sheetTop : null}>
            <View style={styles.sheetHandle} />
            {title ? (
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={type.h2}>{title}</Text>
                  <Slash width={40} style={{ marginTop: 6, marginLeft: 2 }} />
                  {subtitle ? <Text style={[type.small, { marginTop: 8 }]}>{subtitle}</Text> : null}
                </View>
                {dismissable ? <IconButton icon={X} label="Close" onPress={onClose} bg={colors.surfaceHigh} size={38} /> : null}
              </View>
            ) : dismissable ? (
              <View style={styles.sheetClose}><IconButton icon={X} label="Close" onPress={onClose} bg={colors.surfaceHigh} size={36} /></View>
            ) : null}
          </View>
          <ScrollView style={full ? { flex: 1 } : { maxHeight: 560 }} contentContainerStyle={{ paddingBottom: space.lg }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

/** Centered confirmation dialog. */
export const ConfirmDialog: React.FC<{
  visible: boolean; title: string; message: React.ReactNode; confirmLabel?: string; cancelLabel?: string;
  onConfirm: () => void; onCancel: () => void; busy?: boolean; destructive?: boolean; error?: string;
}> = ({ visible, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm, onCancel, busy, destructive = true, error }) => {
  useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) onCancel(); }}>
      <View style={styles.dialogWrap}>
        <View style={styles.dialog}>
          <View style={[styles.emptyIcon, { backgroundColor: destructive ? colors.dangerBg : colors.mint }]}>
            <AlertCircle size={28} color={destructive ? colors.danger : colors.accent} />
          </View>
          <Text style={[type.h2, { textAlign: 'center' }]}>{title}</Text>
          {typeof message === 'string' ? <Text style={[type.body, { textAlign: 'center', marginTop: space.sm }]}>{message}</Text> : message}
          <Alert message={error} style={{ marginTop: space.md }} />
          <View style={{ gap: space.md, marginTop: space.xl, alignSelf: 'stretch' }}>
            <Button title={confirmLabel} onPress={onConfirm} loading={busy} variant={destructive ? 'danger' : 'primary'} />
            <Button title={cancelLabel} onPress={onCancel} disabled={busy} variant="secondary" />
          </View>
        </View>
      </View>
    </Modal>
  );
};

/* ---------- Misc ---------- */

export const Divider: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  useTheme();
  return <View style={[{ height: 1, backgroundColor: colors.border, marginVertical: space.md }, style]} />;
};

export const KeyValue: React.FC<{ icon?: LucideIcon; label: string; value: React.ReactNode }> = ({ icon: Icon, label, value }) => {
  useTheme();
  return (
    <View style={styles.kv}>
      {Icon ? <View style={styles.kvIcon}><Icon size={16} color={colors.accent} /></View> : null}
      <View style={{ flex: 1 }}>
        <Text style={type.label}>{label}</Text>
        {typeof value === 'string' || typeof value === 'number' ? <Text style={[type.h3, { fontSize: 15, marginTop: 1 }]}>{value}</Text> : value}
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  padded: { padding: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colors.border },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.xl },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  buttonSmall: { minHeight: 38, paddingHorizontal: space.lg },
  // tan(12deg) × half the button height: how far a skewed corner pokes out.
  slantInset: { left: 6, right: 6 },
  slantInsetSmall: { left: 4, right: 4 },
  buttonText: { fontFamily: fonts.condensedBlack, fontSize: 17, letterSpacing: 1.3, textTransform: 'uppercase' },
  iconButton: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.iconRing },
  label: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.inkSoft, marginBottom: 7 },
  inputShell: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.fieldBg, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 52 },
  inputFocused: { borderColor: colors.accent, backgroundColor: colors.inputFocusBg },
  input: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink, paddingVertical: Platform.OS === 'ios' ? 14 : 10 },
  inputText: { paddingVertical: 15 },
  stepperValue: { fontFamily: fonts.display, fontSize: 24, color: colors.ink, minWidth: 36, textAlign: 'center' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: colors.surfaceHigh, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: space.md },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', marginBottom: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 16, marginHorizontal: 2 },
  chipText: { fontFamily: fonts.condensed, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase', color: colors.inkSoft },
  badge: { paddingVertical: 3, paddingHorizontal: 10, alignSelf: 'flex-start', marginHorizontal: 2 },
  badgeText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  segmented: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 5, gap: 6 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
  segmentText: { fontFamily: fonts.condensedBlack, fontSize: 15, letterSpacing: 1, textTransform: 'uppercase', color: colors.inkSoft },
  alert: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', padding: space.md, borderRadius: radius.sm, borderLeftWidth: 3, marginBottom: space.md },
  empty: { alignItems: 'center', padding: space.xl },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.mint, borderWidth: 1, borderColor: colors.primaryLine, alignItems: 'center', justifyContent: 'center', marginBottom: space.md, alignSelf: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: { marginTop: 'auto', backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.sm },
  sheetHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, alignSelf: 'center', marginBottom: space.md },
  sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: space.lg },
  // Untitled sheets: room beside the handle for the ✗.
  sheetTop: { minHeight: 44 },
  sheetClose: { position: 'absolute', top: 0, right: 0 },
  dialogWrap: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: space.xl, alignItems: 'center' },
  kv: { flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: space.sm },
  kvIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: space.lg },
  summaryItem: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: space.xs },
  summaryValue: { fontFamily: fonts.display, fontSize: 26, color: colors.ink },
  summaryValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  summaryDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
}));

// Motion: rolling numbers, fade-ins, progress, and the shared reduce-motion setting.
export { FadeIn, ProgressTrack, Skeleton } from './Motion';
export { antonRoll, RollingText, type RollMetrics } from './RollingText';
export { useReduceMotion } from './useReduceMotion';
