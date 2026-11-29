import React from 'react';
import { Text, View } from 'react-native';
import { Moon, Smartphone, Sun } from 'lucide-react-native';
import { Segmented } from '../ui';
import { colors, createStyles, radius, space, type } from '../ui/theme';
import { setThemePreference, useTheme, useThemePreference, type ThemePreference } from '../ui/useTheme';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Profile › Appearance: follow the phone's theme, or always light or dark. */
export const ThemePicker: React.FC = () => {
  const { scheme } = useTheme();
  const preference = useThemePreference();
  const Icon = preference === 'system' ? Smartphone : scheme === 'light' ? Sun : Moon;
  const note = preference === 'system'
    ? `Matches your phone. ${scheme === 'light' ? 'Light' : 'Dark'} right now.`
    : `Always ${preference}, whatever your phone is set to.`;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Icon size={17} color={colors.accent} /></View>
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>Theme</Text>
          <Text style={type.small}>{note}</Text>
        </View>
      </View>
      <Segmented options={OPTIONS} value={preference} onChange={setThemePreference} style={{ marginTop: space.md }} />
    </View>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
}));
