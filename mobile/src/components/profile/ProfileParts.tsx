import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { ChevronRight, Mail, Pencil, Phone, type LucideIcon } from 'lucide-react-native';
import { IconButton } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { formatDateLabel } from '../../utils/format';
import type { Profile } from './AccountSheets';

/** Building blocks shared by the player Profile tab and the owner profile screen. */

const APP_VERSION = Constants.expoConfig?.version ?? '';

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';

/** "Nov 2026" from an ISO date. */
export const monthYear = (iso?: string) => (iso ? formatDateLabel(iso).split(' ').slice(1).join(' ') : '');

/** One row of a settings-style list: icon, label, optional detail, chevron. */
export const MenuRow: React.FC<{ icon: LucideIcon; label: string; detail?: string; onPress: () => void; danger?: boolean; first?: boolean }> = ({ icon: Icon, label, detail, onPress, danger, first }) => {
  useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.rowBorder, pressed && { backgroundColor: colors.surfaceHigh }]}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
    >
      <View style={[styles.rowIcon, danger && { backgroundColor: colors.dangerBg }]}><Icon size={17} color={danger ? colors.danger : colors.accent} /></View>
      <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
      {detail ? <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text> : null}
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
};

/** A titled section; `plain` for content that brings its own card. */
export const Group: React.FC<{ title: string; children: React.ReactNode; plain?: boolean }> = ({ title, children, plain }) => {
  useTheme();
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={[type.label, { marginBottom: space.sm }]}>{title}</Text>
      {plain ? children : <View style={styles.group}>{children}</View>}
    </View>
  );
};

/** Avatar, name, email, phone and "member since", with an edit button. */
export const IdentityCard: React.FC<{ profile: Profile; sinceLabel?: string; onEdit: () => void }> = ({ profile, sinceLabel = 'Member since', onEdit }) => {
  useTheme();
  return (
    <View style={styles.card}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{initials(profile.name)}</Text></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h2} numberOfLines={1}>{profile.name}</Text>
        <View style={styles.meta}><Mail size={13} color={colors.muted} /><Text style={type.small} numberOfLines={1}>{profile.email}</Text></View>
        {profile.phone ? <View style={styles.meta}><Phone size={13} color={colors.muted} /><Text style={type.small}>{profile.phone}</Text></View> : null}
        {profile.createdAt ? <Text style={styles.since}>{sinceLabel} {monthYear(profile.createdAt)}</Text> : null}
      </View>
      <IconButton icon={Pencil} label="Edit profile" onPress={onEdit} bg={colors.surfaceHigh} size={38} />
    </View>
  );
};

export const AppVersionFooter: React.FC = () => {
  useTheme();
  return <Text style={styles.version}>TurfArena{APP_VERSION ? ` · version ${APP_VERSION}` : ''}</Text>;
};

const styles = createStyles(() => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.display, fontSize: 24, color: colors.onAccent },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  since: { fontFamily: fonts.condensed, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent, marginTop: 2 },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, minHeight: 54 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  rowDetail: { ...type.small, maxWidth: 120 },
  version: { ...type.small, textAlign: 'center', marginTop: space.xl },
}));
