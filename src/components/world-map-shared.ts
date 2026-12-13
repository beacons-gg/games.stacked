import { colors, palette } from '@/theme';
import { WORLD_CONFIG } from '@/world/config';
import type { ViewStyle } from 'react-native';

/** Shared by the native (world-map.tsx) and web (world-map.web.tsx) maps. */
export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  /** 'me' is the player's own (approximate) position. */
  kind?: 'challenge' | 'cache' | 'stack' | 'raid' | 'me';
  /** Greyed out: claimed, ended, or out of reach. */
  dim?: boolean;
}

export interface WorldMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  pins?: MapPin[];
  onPinPress?: (id: string) => void;
  /** The map settled after the player panned or zoomed it (not when it moved by itself): its centre. */
  onMoved?: (center: { lat: number; lng: number }) => void;
  style?: ViewStyle;
}

/** The map style for the native map, written out once: given an object, it would be turned into a string on every render. */
export const NATIVE_MAP_STYLE = typeof WORLD_CONFIG.mapStyle === 'string' ? WORLD_CONFIG.mapStyle : JSON.stringify(WORLD_CONFIG.mapStyle);

/** A pin's colours, in the game's Deco: a raid garnet ruled in rose, a stack ruled in sage, a cache in gold, you in blue. */
export function pinColors(pin: MapPin): { bg: string; border: string; fg: string } {
  if (pin.kind === 'me') return { bg: colors.chips, border: colors.text, fg: colors.text };
  if (pin.kind === 'raid') return { bg: palette.garnet, border: palette.rose, fg: colors.text };
  if (pin.kind === 'stack') return { bg: colors.bgDeep, border: colors.win, fg: colors.text };
  if (pin.kind === 'cache') return { bg: colors.bgDeep, border: colors.gold, fg: colors.gold };
  return { bg: colors.gold, border: colors.goldEdge, fg: colors.bgDeep };
}

/**
 * Challenges and stacks hang below their point; caches and "You" stand above
 * theirs, so nearby ones don't cover each other (a stack is always close to you).
 */
export const pinAnchor = (pin: MapPin) =>
  pin.kind === 'me' ? ('center' as const) : pin.kind === 'challenge' || pin.kind === 'stack' || pin.kind === 'raid' ? ('top' as const) : ('bottom' as const);

/** "You" is a small dot, not a label, so it never hides a pin you can tap. Draw it first (underneath). */
export const ME_DOT = 14;

/** The player's own pin, when their position is known. */
export const mePin = (you: { lat: number; lng: number } | null): MapPin[] => (you ? [{ id: 'me', lat: you.lat, lng: you.lng, label: 'You', kind: 'me' }] : []);
export const sortPins = (pins: MapPin[]) => [...pins].sort((a, b) => Number(b.kind === 'me') - Number(a.kind === 'me'));
