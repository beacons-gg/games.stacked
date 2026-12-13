/**
 * The tab bar: PLAY · CARDS · WORLD · YOU, in deep ink under a double gilt
 * rule, with a gold bar over the tab you're on and a gold diamond on a tab
 * with news. It sits on the bottom safe-area inset, so it clears Android's
 * navigation bar and the iPhone's home indicator.
 */
import { shareCounts, useShares } from '@/storage/shares';
import { colors } from '@/theme';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { HOME_ROUTE } from '@/utils/navigation';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DecoIcon } from './deco-icons';

const TABS = [
  { route: HOME_ROUTE, label: 'PLAY', icon: 'play' },
  { route: 'collection', label: 'CARDS', icon: 'cards' },
  { route: 'discover', label: 'WORLD', icon: 'world' },
  { route: 'you', label: 'YOU', icon: 'you' },
] as const;

export function TabBar({ state, navigation, insets }: BottomTabBarProps) {
  const shares = useShares();
  const fresh = shares ? shareCounts(shares).fresh : 0;
  const current = state.routes[state.index]?.name;
  // `index` and `play` are both Home: the Play tab.
  const on = current === 'index' || current === 'play' ? HOME_ROUTE : current;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8), paddingLeft: insets.left, paddingRight: insets.right }]} accessibilityRole="tablist">
      <View style={styles.rule} />
      <View style={styles.row}>
        {TABS.map((tab) => {
          const focused = on === tab.route;
          const news = tab.route === 'you' && fresh > 0;
          const color = focused ? colors.gold : colors.textMute;
          const press = () => {
            const route = state.routes.find((r) => r.name === tab.route);
            const event = navigation.emit({ type: 'tabPress', target: route?.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(tab.route);
          };
          return (
            <Pressable
              key={tab.route}
              onPress={press}
              accessibilityRole="tab"
              aria-selected={focused}
              accessibilityLabel={news ? `${tab.label}, new` : tab.label}
              style={({ pressed }) => [styles.tab, pressed && { opacity: 0.6 }]}
            >
              {focused ? <View style={styles.onBar} /> : null}
              <DecoIcon name={tab.icon} size={25} color={color} />
              <Text style={[styles.label, { color }]}>{tab.label}</Text>
              {news ? <View style={styles.news} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const PAD_TOP = 10;

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.bgDeep, paddingTop: PAD_TOP },
  /** The double gilt rule along the top. */
  rule: { position: 'absolute', left: 0, right: 0, top: 0, height: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, opacity: 0.8 },
  row: { flexDirection: 'row', justifyContent: 'space-around', width: '100%', maxWidth: 480, alignSelf: 'center' },
  tab: { width: 72, alignItems: 'center', gap: 5, paddingBottom: 2 },
  /** Over the tab you're on, on the rule. */
  onBar: { position: 'absolute', top: -PAD_TOP, width: 28, height: 3, backgroundColor: colors.gold },
  label: { fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  /** News on a tab: a small gold diamond, not a round dot. */
  news: { position: 'absolute', top: -1, right: 17, width: 8, height: 8, backgroundColor: colors.gold, borderWidth: 1.5, borderColor: colors.bgDeep, transform: [{ rotate: '45deg' }] },
});
