import { colors } from '@/theme';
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

export const pinColor = (pin: MapPin) =>
  pin.kind === 'me' ? colors.chips : pin.kind === 'cache' ? colors.mult : pin.kind === 'stack' ? colors.win : pin.kind === 'raid' ? colors.lose : colors.gold;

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
