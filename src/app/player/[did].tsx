/**
 * Another player, as STACKED shows them: their name and avatar, and the two
 * things a player can do about someone: block them (on this device) and
 * report them to the people who run STACKED.
 */
import { Avatar } from '@/components/avatar';
import { Screen, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { useBeacon } from '@/hooks/use-beacon';
import { useShownPlayer } from '@/hooks/use-profile';
import { blockPlayer, unblockPlayer } from '@/storage/blocked';
import { colors, monoFont, titleStyle } from '@/theme';
import { emailSupport, SUPPORT_EMAIL } from '@/utils/contact';
import { haptic } from '@/utils/haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

export default function PlayerScreen() {
  const { did } = useLocalSearchParams<{ did: string }>();
  const beacon = useBeacon();
  const { profile, name, blocked } = useShownPlayer(did);
  const [reported, setReported] = useState<null | 'sent' | 'no-mail'>(null);

  if (beacon.status === 'unknown') return <Screen kicker="PLAYER">{null}</Screen>;
  if (did === beacon.wallet?.account.did) {
    return (
      <Screen kicker="PLAYER" title="That’s you">
        <Button label="Your identity" variant="secondary" onPress={() => router.replace('/identity')} />
      </Screen>
    );
  }

  const report = async () => {
    const sent = await emailSupport(
      'Report a player',
      `Player ID: ${did}\nName shown in STACKED: ${name}\n\nWhat happened (their name, their avatar, or something else):\n`,
    );
    setReported(sent ? 'sent' : 'no-mail');
  };

  return (
    <Screen kicker="PLAYER" title={name}>
      <Panel style={styles.gap}>
        <View style={styles.who}>
          <Avatar did={did} profile={profile} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.big} numberOfLines={1}>
              {name}
            </Text>
            <Text style={text.small}>{blocked ? 'Blocked. You see their generated name, and their lines in feeds are hidden.' : 'Another STACKED player.'}</Text>
          </View>
        </View>
        <Text style={styles.mono} selectable>
          {did}
        </Text>
      </Panel>

      <Panel style={styles.gap}>
        <Text style={text.kicker}>BLOCK</Text>
        <Text style={text.body}>
          {blocked
            ? 'Unblock to see their name and avatar again.'
            : 'Hide their name and avatar on this device, and their lines in challenge and raid feeds. Their scores still count.'}
        </Text>
        <Button
          label={blocked ? 'Unblock' : `Block ${name}`}
          variant={blocked ? 'secondary' : 'danger'}
          onPress={() => {
            haptic.select();
            if (blocked) unblockPlayer(did);
            else blockPlayer(did);
          }}
        />
      </Panel>

      <Panel style={styles.gap}>
        <Text style={text.kicker}>REPORT</Text>
        <Text style={text.body}>
          Offensive name or avatar, or cheating? Report it to the people who run STACKED. They can block a player from our
          servers.
        </Text>
        <Button label="Report this player" variant="secondary" onPress={report} />
        {reported ? (
          <Text style={text.body}>
            {reported === 'no-mail' ? `If no email opened, write to ${SUPPORT_EMAIL} with the player ID above.` : 'Thanks. Send the email to finish the report.'}
            {blocked ? '' : ' You can block them too.'}
          </Text>
        ) : null}
        {reported === 'no-mail' ? (
          <Text style={styles.email} selectable>
            {SUPPORT_EMAIL}
          </Text>
        ) : null}
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  big: { color: colors.gold, fontSize: 24, ...titleStyle() },
  mono: { color: colors.textMute, fontSize: 11, fontFamily: monoFont },
  email: { color: colors.text, fontSize: 15, fontWeight: '700' },
});
