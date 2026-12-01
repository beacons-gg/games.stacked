import type { PlayerProfile } from '@/beacon/profiles';
import { usePlayerProfile, playerName } from '@/hooks/use-profile';
import { useBlockedPlayers } from '@/storage/blocked';
import { colors } from '@/theme';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

/** A player's avatar: their photo, their emoji, or the first letter of their name. */
export function Avatar({ did, profile, size = 28 }: { did: string; profile: PlayerProfile | null | undefined; size?: number }) {
  const [broken, setBroken] = useState(false);
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (profile?.imageUrl && !broken) {
    return <Image source={{ uri: profile.imageUrl }} style={[styles.circle, box]} onError={() => setBroken(true)} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.circle, box]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {profile?.emoji ? (
        <Text style={{ fontSize: size * 0.58, lineHeight: size * 0.8 }}>{profile.emoji}</Text>
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.45 }]}>{Array.from(playerName(did, profile))[0]?.toUpperCase()}</Text>
      )}
    </View>
  );
}

/**
 * What we show of another player: nothing of a blocked player beyond their
 * generated nickname, and no photos (STACKED can't check a photo, so only
 * emoji avatars from other players show).
 */
export function shownProfile(profile: PlayerProfile | null | undefined, blocked: boolean): PlayerProfile | null | undefined {
  if (blocked) return null;
  return profile?.imageUrl ? { ...profile, imageUrl: null } : profile;
}

/**
 * A player's name and avatar, for a feed row or a line of text. Another
 * player's tag opens their player screen (block, report), unless `link` is
 * false: inside something that's already a button.
 */
export function PlayerTag({ did, size = 18, style, you, link = true }: { did: string; size?: number; style?: StyleProp<TextStyle>; you?: boolean; link?: boolean }) {
  const blocked = useBlockedPlayers().includes(did);
  const profile = usePlayerProfile(did);
  const shown = you ? profile : shownProfile(profile, blocked);
  const name = you ? 'You' : playerName(did, shown);
  const tag = (
    <>
      <Avatar did={did} profile={shown} size={size} />
      <Text style={style} numberOfLines={1}>
        {name}
      </Text>
    </>
  );
  if (you || !link) return <View style={styles.tag}>{tag}</View>;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/player/[did]', params: { did } })}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint="Opens this player, to block or report them"
      hitSlop={6}
      style={({ pressed }) => [styles.tag, pressed && { opacity: 0.6 }]}
    >
      {tag}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { color: colors.gold, fontWeight: '900' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
});
