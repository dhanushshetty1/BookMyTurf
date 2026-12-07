import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Anton_400Regular } from '@expo-google-fonts/anton/400Regular';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { BarlowCondensed_900Black_Italic } from '@expo-google-fonts/barlow-condensed/900Black_Italic';
import { BarlowCondensed_800ExtraBold_Italic } from '@expo-google-fonts/barlow-condensed/800ExtraBold_Italic';
import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { hydrate, logout, store } from '../store';
import { setSessionEndedHandler } from '../services/api';
import { completeOnboarding, hasCompletedOnboarding, readStoredSession } from '../lib/session';
import { Splash } from '../components/launch/Splash';
import { Onboarding } from '../components/launch/Onboarding';
import { GameReminders } from '../components/booking/GameReminders';
import { PushNotifications } from '../components/launch/PushNotifications';
import { withMonitoring } from '../lib/monitoring';
import { useQuietUpdates } from '../lib/appUpdates';
import { ChatLauncher } from '../features/chat/ChatLauncher';
import { AppHealthGate } from '../components/launch/AppHealthGate';
import { SignedOutGate, showSignedOut } from '../components/launch/SignedOut';
import { AccountMomentGate } from '../components/launch/AccountMoments';
import { GateOpenWatch } from '../components/booking/GateOpen';
import { PlayerOfferMoments } from '../components/offers/PlayerOfferMoments';
import { colors, fonts } from '../components/ui/theme';
import { useTheme } from '../components/ui/useTheme';

// Signed out elsewhere (password changed, or TurfArena support ended the session): clear the
// login here too and say why ("Signed out"). Screens that need an account send the person back
// to the start on their own.
setSessionEndedHandler((ended) => {
  if (!store.getState().auth.user) return;
  store.dispatch(logout());
  showSignedOut(ended);
});

// Keep the native launch screen up until the splash fonts are ready.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

type Phase = 'splash' | 'onboarding' | 'app';

function RootLayout() {
  useQuietUpdates();
  // Importing useTheme applies the saved theme (or the phone's) before the first frame.
  const { isDark } = useTheme();
  const [fontsLoaded, fontError] = useFonts({
    Anton_400Regular, BarlowCondensed_700Bold, BarlowCondensed_800ExtraBold_Italic, BarlowCondensed_900Black_Italic,
    Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);
  const [splashDone, setSplashDone] = useState(false);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [onboardingDone, setOnboardingDone] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([readStoredSession(), hasCompletedOnboarding().catch(() => false)]).then(([user, done]) => {
      store.dispatch(hydrate(user));
      if (active) setOnboarded(done);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => undefined);
    if (fontError) console.warn('Font loading failed; falling back to system fonts.', fontError);
  }, [fontsReady, fontError]);

  const handleSplashFinish = useCallback(() => setSplashDone(true), []);

  // The app opens once the splash has played and the stored session is read.
  const phase: Phase = !splashDone || onboarded === null ? 'splash' : onboarded || onboardingDone ? 'app' : 'onboarding';

  // Render nothing until fonts are registered (the native launch screen stays up).
  // Text drawn before a font registers falls back to the system font on iOS and
  // does not switch over later, so screens must not mount any earlier.
  if (!fontsReady) return null;

  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
            screenOptions={{
              headerShadowVisible: false,
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.ink,
              headerTitleStyle: { fontFamily: fonts.display, fontSize: 20 },
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="turf/[id]/index" options={{ headerShown: false }} />
            <Stack.Screen name="turf/[id]/book" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ title: 'Log in', presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="forgot-password" options={{ title: 'Reset password', presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="register" options={{ title: 'Create account', presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="owner-apply" options={{ title: 'Owner application', headerShown: false }} />
            <Stack.Screen name="owner-register" options={{ title: 'Owner invitation', headerShown: false }} />
            <Stack.Screen name="owner/index" options={{ headerShown: false }} />
            <Stack.Screen name="owner/profile" options={{ headerShown: false }} />
            <Stack.Screen name="owner/board" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen name="match/new" options={{ headerShown: false }} />
            <Stack.Screen name="match/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="watch/index" options={{ headerShown: false }} />
            <Stack.Screen name="watch/[code]" options={{ headerShown: false }} />
            <Stack.Screen name="chat/index" options={{ headerShown: false }} />
        </Stack>
        <GameReminders />
        <PushNotifications />
        {/* Before the launch overlay, so the splash and onboarding cover it. */}
        {phase === 'app' ? <ChatLauncher /> : null}
        {phase === 'app' ? <PlayerOfferMoments /> : null}
        {phase === 'app' ? <GateOpenWatch /> : null}
        {phase === 'app' ? <SignedOutGate /> : null}
        {phase === 'app' ? <AccountMomentGate /> : null}
        {phase === 'app' ? <AppHealthGate /> : null}
        {phase !== 'app' ? (
          <View style={StyleSheet.absoluteFill}>
            {phase === 'splash' ? (
              <Splash onFinish={handleSplashFinish} />
            ) : (
              <Onboarding onComplete={() => { void completeOnboarding(); setOnboardingDone(true); }} />
            )}
          </View>
        ) : null}
      </SafeAreaProvider>
    </Provider>
  );
}

export default withMonitoring(RootLayout);
