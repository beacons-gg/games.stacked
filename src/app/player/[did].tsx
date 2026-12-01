/**
 * Another player, as STACKED shows them: their name and avatar, and the two
 * things a player can do about someone: block them (on this device) and
 * report them to the people who run STACKED.
 */
import { Avatar, shownProfile } from '@/components/avatar';
import { Screen, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { useBeacon } from '@/hooks/use-beacon';
import { playerName, usePlayerProfile } from '@/hooks/use-profile';
import { blockPlayer, unblockPlayer, useBlockedPlayers } from '@/storage/blocked';
import { colors, monoFont, titleStyle } from '@/theme';
import { emailSupport, SUPPORT_EMAIL } from '@/utils/contact';
import { haptic } from '@/utils/haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

export default function PlayerScreen() {
  const { did } = useLocalSearchParams<{ did: string }>();
  const beacon = useBeacon();
  const blocked = useBlockedPlayers().includes(did);
  const profile = shownProfile(usePlayerProfile(did), blocked);
  const [noMail, setNoMail] = useState(false);
  const [reported, setReported] = useState(false);
  const name = playerName(did, profile);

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
    setNoMail(!sent);
    setReported(true);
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
        <Text style={styles.p}>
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
        <Text style={styles.p}>
          Offensive name or avatar, or cheating? Report it to the people who run STACKED. They can block a player from our
          servers.
        </Text>
        <Button label="Report this player" variant="secondary" onPress={report} />
        {reported ? (
          <Text style={styles.p}>
            {noMail ? `No mail app opened. Email ${SUPPORT_EMAIL} with the player ID above.` : 'Thanks. Send the email to finish the report.'}
            {blocked ? '' : ' You can block them too.'}
          </Text>
        ) : null}
        {noMail ? (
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
  p: { color: colors.textDim, fontSize: 14, lineHeight: 21 },
  mono: { color: colors.textMute, fontSize: 11, fontFamily: monoFont },
  email: { color: colors.text, fontSize: 15, fontWeight: '700' },
});
