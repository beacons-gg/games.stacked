import { BeaconProvider } from '@/hooks/use-beacon';
import { useOtaForegroundCheck } from '@/hooks/use-ota';
import { colors, titleFonts } from '@/theme';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.gold },
};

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
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
        </ThemeProvider>
      </BeaconProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
