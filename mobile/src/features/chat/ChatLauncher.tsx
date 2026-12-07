import React from 'react';
import { Pressable } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sparkles } from 'lucide-react-native';
import { colors, createStyles, glow } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { useAppSelector } from '../../store';
import { CHAT_TEXT } from './chatLabels';

/** Screens that show the button. Never on booking, checkout or scoring, where it would cover actions. */
const TABS = ['/', '/turfs', '/account', '/profile'];
const CONSOLES = ['/owner', '/admin'];
/** The tab bar's height (same sum as the tabs layout), so the button sits just above it. */
const tabBarHeight = (bottomInset: number) => 64 + Math.max(bottomInset, 12) + 8;

/** The floating assistant button for signed-in accounts. Always shown: the menu needs no AI. */
export function ChatLauncher() {
  useTheme();
  const user = useAppSelector((s) => s.auth.user);
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const onTabs = TABS.includes(pathname);
  if (!user || !(onTabs || CONSOLES.includes(pathname))) return null;
  const bottom = onTabs ? tabBarHeight(insets.bottom) + 12 : insets.bottom + 20;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={CHAT_TEXT.open}
      onPress={() => router.push('/chat')}
      hitSlop={6}
      style={({ pressed }) => [styles.fab, glow, { bottom }, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Sparkles size={24} color={colors.onAccent} strokeWidth={2.4} />
    </Pressable>
  );
}

const styles = createStyles(() => ({
  fab: {
    position: 'absolute',
    right: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
}));
