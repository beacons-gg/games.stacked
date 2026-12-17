/**
 * You, the fourth tab: who you are (avatar, name, stats), what you shared, your
 * backup and recovery phrase, and the settings, help and legal pages.
 */
import type { BackupState } from '@/backup/sync';
import { groupCollection } from '@/collection/deck';
import { Avatar } from '@/components/avatar';
import { DecoIcon, type DecoIconName } from '@/components/deco-icons';
import { HowToPlaySteps } from '@/components/how-to-play';
import { Badge, Screen, text } from '@/components/layout';
import { turnNotificationsOn } from '@/components/notifications';
import { TitledSheet } from '@/components/help';
import { LinkRow } from '@/components/info-section';
import { Button, Panel } from '@/components/ui';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { useBackupStatus } from '@/hooks/use-backup';
import { useBeacon } from '@/hooks/use-beacon';
import { buildLabel } from '@/hooks/use-ota';
import { OWN_PROFILE_MAX_AGE, playerName, usePlayerProfile } from '@/hooks/use-profile';
import { notificationsSupported } from '@/notifications';
import { loadAllCards } from '@/storage/collection';
import { loadProfile, type Profile } from '@/storage/saves';
import { updateSettings, useSettings } from '@/storage/settings';
import { shareCounts, useShares } from '@/storage/shares';
import { colors, formatScore, titleStyle } from '@/theme';
import Constants from 'expo-constants';
import { Link, router, useFocusEffect, type Href } from 'expo-router';
import { Children, useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

const MEDAL = 84;
/** An octagon with its corners cut at 30%, on a 100 grid. */
const OCTAGON = '30,0 70,0 100,30 100,70 70,100 30,100 0,70 0,30';

/** Your avatar in a gilt octagon, your name, and the way to change them. */
function Medal() {
  const beacon = useBeacon();
  const did = beacon.wallet?.account.did ?? null;
  const profile = usePlayerProfile(did, OWN_PROFILE_MAX_AGE, true);
  const named = !!profile?.name;
  const link = did ? (named || profile === undefined ? 'Edit name and avatar' : 'Pick your name') : beacon.status === 'locked' ? 'Unlock your identity' : 'Join the World';
  return (
    <View style={styles.medal}>
      <View style={styles.octagon}>
        <Svg width={MEDAL} height={MEDAL} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          <Polygon points={OCTAGON} fill={colors.chartSea} stroke={colors.gold} strokeWidth={4} />
        </Svg>
        {/* In a View: on the web a bare svg would paint under the octagon. */}
        <View>{did ? <Avatar did={did} profile={profile} size={58} /> : <DecoIcon name="you" size={40} color={colors.textMute} />}</View>
      </View>
      {did ? (
        <Text style={styles.name} accessibilityRole="header" numberOfLines={1}>
          {playerName(did, profile)}
        </Text>
      ) : null}
      <Pressable onPress={() => router.push('/identity')} accessibilityRole="link" hitSlop={8}>
        <Text style={[text.link, styles.edit]}>{link}</Text>
      </Pressable>
    </View>
  );
}

/** Best score, wins of runs, and cards found, split by hairlines. */
function Stats() {
  const [stats, setStats] = useState<{ profile: Profile; found: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      Promise.all([loadProfile(), loadAllCards()]).then(([profile, owned]) => setStats({ profile, found: groupCollection(data, owned).length }));
    }, []),
  );
  const cells = [
    { value: stats ? formatScore(stats.profile.bestScore) : '–', label: 'BEST' },
    { value: stats ? `${stats.profile.wins}/${stats.profile.runs}` : '–', label: 'WINS' },
    { value: stats ? String(stats.found) : '–', label: 'CARDS' },
  ];
  return (
    <Panel style={styles.stats}>
      {cells.map((c, i) => (
        <View key={c.label} style={[styles.stat, i > 0 && styles.statRule]} accessible accessibilityLabel={`${c.label.toLowerCase()} ${c.value}`}>
          <Text style={styles.statValue}>{c.value}</Text>
          <Text style={styles.statLabel}>{c.label}</Text>
        </View>
      ))}
    </Panel>
  );
}

/**
 * One line of a list panel: an icon, a label, and on the right a switch (`on`),
 * its state (a gold badge when `badge`), or a chevron.
 */
function Row({
  icon,
  label,
  onPress,
  on,
  state,
  stateColor = colors.textMute,
  badge,
}: {
  icon: DecoIconName;
  label: string;
  onPress: () => void;
  on?: boolean;
  state?: string;
  stateColor?: string;
  badge?: boolean;
}) {
  const right =
    on !== undefined ? (
      <Switch on={on} />
    ) : !state ? (
      <Text style={styles.chevron}>›</Text>
    ) : badge ? (
      <Badge label={state} />
    ) : (
      <Text style={[styles.rowState, { color: stateColor }]}>{state}</Text>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={on === undefined ? 'button' : 'switch'}
      aria-checked={on}
      accessibilityLabel={state ? `${label}, ${state}` : label}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <DecoIcon name={icon} size={18} color={colors.gold} />
      <Text style={styles.rowLabel}>{label}</Text>
      {right}
    </Pressable>
  );
}

/** A panel of rows, with a hairline between two rows. */
function List({ children }: { children: ReactNode }) {
  return (
    <Panel style={styles.list}>
      {Children.toArray(children).map((row, i) => (
        <View key={i} style={i > 0 ? styles.rule : undefined}>
          {row}
        </View>
      ))}
    </Panel>
  );
}

/** A deco switch: a ruled box with a diamond knob, gold when on. */
function Switch({ on }: { on: boolean }) {
  return (
    <View style={[styles.switch, on && styles.switchOn]}>
      <View style={[styles.knob, on && styles.knobOn]} />
    </View>
  );
}

/** What Card backup says on its row; null hides the row (no server keeps backups). */
function backupState(state: BackupState): { label: string; color: string } | null {
  switch (state) {
    case 'unavailable':
      return null;
    case 'off':
      return { label: 'Off', color: colors.textMute };
    case 'saved':
    case 'waiting':
    case 'pending':
      return { label: 'On', color: colors.win };
    default:
      return { label: 'Check', color: colors.lose };
  }
}

/** Your shared cards, backup and recovery phrase. */
function Keeps() {
  const beacon = useBeacon();
  const shares = useShares();
  const backup = useBackupStatus();
  const did = beacon.wallet?.account.did;
  const { fresh, waiting } = shareCounts(shares ?? []);
  const shown = did ? backupState(backup.state) : null;
  return (
    <List>
      <Row
        icon="share"
        label="Your shared cards"
        state={fresh ? `${fresh} WON` : waiting ? `${waiting} waiting` : undefined}
        badge={fresh > 0}
        onPress={() => router.push('/shared')}
      />
      {shown ? <Row icon="shield" label="Card backup" state={shown.label} stateColor={shown.color} onPress={() => router.push('/identity')} /> : null}
      {did && !beacon.needsPassphrase ? <Row icon="key" label="Recovery phrase" onPress={() => router.push('/identity')} /> : null}
    </List>
  );
}

function Settings() {
  const { sound, notifications, distance } = useSettings();
  const [how, setHow] = useState(false);
  return (
    <>
      <List>
        <Row icon="sound" label="Sound" on={sound} onPress={() => updateSettings({ sound: !sound })} />
        {notificationsSupported ? (
          <Row icon="bell" label="Notifications" on={!!notifications} onPress={() => (notifications ? updateSettings({ notifications: false }) : void turnNotificationsOn())} />
        ) : null}
        <Row icon="pin" label="Distances in km" on={distance === 'km'} onPress={() => updateSettings({ distance: distance === 'km' ? 'mi' : 'km' })} />
        <Row icon="book" label="How to play" onPress={() => setHow(true)} />
      </List>
      <TitledSheet title="How to play" visible={how} onClose={() => setHow(false)}>
        <HowToPlaySteps />
      </TitledSheet>
    </>
  );
}

const DEV: [string, Href][] = [
  ['Dev: Beacon smoke test', '/dev/beacon'],
  ['Dev: Native check', '/dev/native'],
  ['Dev: Card variants', '/dev/cards'],
];

export default function YouScreen() {
  return (
    <Screen tab>
      <Medal />
      <Stats />
      <Keeps />
      <Settings />
      <LinkRow>
        <Link href="/support" style={text.link}>
          Support
        </Link>
        <Link href="/terms" style={text.link}>
          Terms
        </Link>
        <Link href="/privacy" style={text.link}>
          Privacy
        </Link>
      </LinkRow>
      <Text style={styles.build} selectable>
        {buildLabel(Constants.expoConfig?.version)}
      </Text>
      {__DEV__ ? DEV.map(([label, href]) => <Button key={label} label={label} variant="ghost" onPress={() => router.push(href)} />) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  medal: { alignItems: 'center', gap: 7, paddingTop: 8 },
  octagon: { width: MEDAL, height: MEDAL, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 25, maxWidth: '100%', ...titleStyle() },
  edit: { fontSize: 12.5 },
  stats: { flexDirection: 'row', paddingVertical: 12 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  /** The hairline between two stats. */
  statRule: { borderLeftWidth: 1, borderLeftColor: colors.line },
  statValue: { color: colors.gold, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: colors.textMute, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  list: { paddingVertical: 4, paddingHorizontal: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 44 },
  rowLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  rowState: { color: colors.textMute, fontSize: 12, fontWeight: '800' },
  chevron: { color: colors.textMute, fontSize: 22 },
  switch: { width: 36, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep, justifyContent: 'center', paddingHorizontal: 3 },
  switchOn: { backgroundColor: colors.gold, borderColor: colors.goldEdge, alignItems: 'flex-end' },
  knob: { width: 11, height: 11, backgroundColor: colors.textMute, transform: [{ rotate: '45deg' }] },
  knobOn: { backgroundColor: colors.bgDeep },
  build: { color: colors.textMute, fontSize: 11, textAlign: 'center' },
});
