import React from 'react';
import { View, type ColorValue } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, MapPin, Ticket, UserRound } from 'lucide-react-native';
import { useAppSelector } from '../../store';
import { colors, fonts, SLANT } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';

/** Tab icon with a lime slash under the active tab (splash underline motif). */
const TabIcon: React.FC<{ Icon: typeof Home; color: ColorValue; focused: boolean }> = ({ Icon, color, focused }) => {
  useTheme();
  return (
    <View style={{ alignItems: 'center' }}>
      <Icon color={color} size={22} strokeWidth={focused ? 2.6 : 2} />
      <View style={{ marginTop: 4, width: 18, height: 3, backgroundColor: focused ? colors.accent : 'transparent', transform: [{ skewX: SLANT }] }} />
    </View>
  );
};

export default function TabsLayout() {
  useTheme();
  const user = useAppSelector((state) => state.auth.user);
  const insets = useSafeAreaInsets();
  // Lift the icons and labels clear of the home indicator / gesture bar.
  const bottomGap = Math.max(insets.bottom, 12) + 8;

  // Owners and admins have their own consoles, like the web app.
  if (user?.role === 'OWNER') return <Redirect href="/owner" />;
  if (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') return <Redirect href="/admin" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.chrome, borderTopColor: colors.border, height: 64 + bottomGap, paddingTop: 10, paddingBottom: bottomGap },
        tabBarItemStyle: { paddingVertical: 0 },
        tabBarLabelStyle: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color, focused }) => <TabIcon Icon={Home} color={color} focused={focused} /> }} />
      <Tabs.Screen name="turfs" options={{ title: 'Turfs', tabBarIcon: ({ color, focused }) => <TabIcon Icon={MapPin} color={color} focused={focused} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Bookings', tabBarIcon: ({ color, focused }) => <TabIcon Icon={Ticket} color={color} focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color, focused }) => <TabIcon Icon={UserRound} color={color} focused={focused} /> }} />
    </Tabs>
  );
}
