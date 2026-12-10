import { cleanName, type PlayerProfile } from '@/beacon/profiles';
import { playerName, useShownPlayer } from '@/hooks/use-profile';
import { colors } from '@/theme';
import { haptic } from '@/utils/haptics';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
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
 * A player's name and avatar, for a feed row or a line of text. Another
 * player's tag opens their player screen (block, report), unless `link` is
 * false: inside something that's already a button.
 */
export function PlayerTag({ did, size = 18, style, you, link = true }: { did: string; size?: number; style?: StyleProp<TextStyle>; you?: boolean; link?: boolean }) {
  const shown = useShownPlayer(did, you);
  const name = you ? 'You' : shown.name;
  const tag = (
    <>
      <Avatar did={did} profile={shown.profile} size={size} />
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

/** The emoji avatars a player can pick. */
export const AVATAR_EMOJI = ['🦊', '🦉', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐲', '🐺', '🦝', '🐧', '🦀', '🐝', '🦋', '🐢', '🍀', '🔥', '⭐', '🌙', '⚡', '🎲', '🃏', '👑', '💎', '🎯', '🚀', '🍕'];

/** What a name and avatar being edited look like, before they're saved (`saved`: the profile as it is now). */
export function draftProfile(name: string, avatar: string | null, saved: PlayerProfile | null | undefined): PlayerProfile {
  return {
    name: cleanName(name) || null,
    emoji: avatar?.startsWith('emoji:') ? avatar.slice(6) : null,
    imageUrl: avatar?.startsWith('image:') ? (saved?.imageUrl ?? null) : null,
    avatar,
    version: 0,
  };
}

/** One avatar to pick, in a row or grid of them. */
export function AvatarChoice({ selected, onPress, label, size = 42, children }: { selected: boolean; onPress: () => void; label: string; size?: number; children: ReactNode }) {
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={label}
      style={[styles.choice, { width: size, height: size, borderRadius: size / 2 }, selected && styles.choiceOn]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: { borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgDeep },
  choiceOn: { borderColor: colors.gold, borderWidth: 2, backgroundColor: colors.panelHi },
  circle: { backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { color: colors.gold, fontWeight: '900' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
});
