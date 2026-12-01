import type { PlayerProfile } from '@/beacon/profiles';
import { usePlayerProfile, playerName } from '@/hooks/use-profile';
import { colors } from '@/theme';
import { useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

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

/** A player's name and avatar, for a feed row or a line of text. */
export function PlayerTag({ did, size = 18, style, you }: { did: string; size?: number; style?: StyleProp<TextStyle>; you?: boolean }) {
  const profile = usePlayerProfile(did);
  return (
    <View style={styles.tag}>
      <Avatar did={did} profile={profile} size={size} />
      <Text style={style} numberOfLines={1}>
        {you ? 'You' : playerName(did, profile)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { color: colors.gold, fontWeight: '900' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
});
