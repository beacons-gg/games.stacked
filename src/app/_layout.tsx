import { text } from '@/components/layout';
import { JoinWorldProvider } from '@/components/join-world';
import { BeaconProvider, useBeacon } from '@/hooks/use-beacon';
import { useNotifications } from '@/hooks/use-notifications';
import { useShareWatch } from '@/hooks/use-share-watch';
import { useOtaForegroundCheck } from '@/hooks/use-ota';
import { colors, titleFonts } from '@/theme';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** The tabs sit under every other screen, also one opened from a link or a web reload: Back and Home lead to them. */
export const unstable_settings = { anchor: '(tabs)' };

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.gold },
};

/**
 * The app, or, once the player deleted their identity, only a note while it
 * starts again: no screen keeps running on the deleted identity's state.
 */
function AppOrDeleted() {
  const { status } = useBeacon();
  if (status === 'deleted') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 }}>
        <Text style={text.title}>Deleted</Text>
        <Text style={[text.body, { textAlign: 'center' }]}>Your identity and everything STACKED kept on this device are gone. If STACKED doesn’t start again on its own, close it and open it again.</Text>
      </View>
    );
  }
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
      <Background />
    </>
  );
}

/** Watching the player's stacks, and notifications: beside the screens, and stopped with them once an identity is deleted. */
function Background() {
  useShareWatch();
  useNotifications();
  return null;
}

export default function RootLayout() {
  useOtaForegroundCheck();
  // Native: wait for the title fonts behind the splash (they're local files, so
  // it's brief). Text laid out before a font loads keeps the fallback on Android.
  // Web has no splash, so it renders straight away and swaps the font in.
  const [fontsLoaded, fontError] = useFonts(titleFonts);
  const [gaveUp, setGaveUp] = useState(false);
  const fontsSettled = fontsLoaded || !!fontError || gaveUp;
  useEffect(() => {
    if (fontsSettled) SplashScreen.hideAsync().catch(() => {});
  }, [fontsSettled]);
  useEffect(() => {
    // Never trap the player behind the splash if font loading hangs: carry on with system fonts.
    const t = setTimeout(() => setGaveUp(true), 3000);
    return () => clearTimeout(t);
  }, []);
  if (!fontsSettled && Platform.OS !== 'web') return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <BeaconProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <JoinWorldProvider>
            <AppOrDeleted />
          </JoinWorldProvider>
        </ThemeProvider>
      </BeaconProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
