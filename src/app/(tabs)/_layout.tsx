import { TabBar } from '@/components/tab-bar';
import { useBeacon } from '@/hooks/use-beacon';
import { colors } from '@/theme';
import { HOME_ROUTE } from '@/utils/navigation';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** The four tabs (Play, Cards, World, You). Every other screen is pushed over them, without the tab bar. */
export default function TabsLayout() {
  const beacon = useBeacon();
  const still = useReducedMotion();
  // Find the player's identity, whichever tab opens first.
  useEffect(() => {
    beacon.probe();
  }, [beacon]);
  return (
    <Tabs
      // The web's Back walks the tabs you visited; Android's Back goes to Play, then leaves.
      backBehavior={Platform.OS === 'web' ? 'history' : 'firstRoute'}
      tabBar={(props) => <TabBar {...props} />}
      // Switching tabs, the screens cross-fade with a slight slide (only a fade with Reduce Motion on).
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, animation: still ? 'fade' : 'shift' }}
    >
      {/* The first screen is where the tabs open: Home. The other Home route (`play` or `index`) is never shown. */}
      <Tabs.Screen name={HOME_ROUTE} />
      <Tabs.Screen name={HOME_ROUTE === 'play' ? 'index' : 'play'} />
      <Tabs.Screen name="collection" />
      <Tabs.Screen name="discover" />
      <Tabs.Screen name="you" />
    </Tabs>
  );
}
