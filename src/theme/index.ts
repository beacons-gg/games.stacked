import type { Rarity, Suit } from '@/game';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display/700Bold';
import { PlayfairDisplay_900Black } from '@expo-google-fonts/playfair-display/900Black';
import { Platform, type TextStyle } from 'react-native';

/**
 * The STACKED look, a 1920s Art Deco palette: ink black, bottle-green panels
 * framed in thin antique-gold rules, champagne and cream, sage and rose. The
 * other shades below are these hues made darker or lighter where a role needs
 * contrast.
 */
export const palette = {
  ink: '#151316',
  bottleGreen: '#1B2C22',
  antiqueGold: '#A58A62',
  brass: '#C8A66C',
  champagne: '#C1AC85',
  cream: '#F6EBD3',
  paleGold: '#EFD8AD',
  sage: '#86B89A',
  rose: '#E07A6E',
  garnet: '#8E2F2B',
} as const;

const P = palette;

export const colors = {
  bg: P.ink,
  bgDeep: '#0C0B0D',
  panel: P.bottleGreen,
  panelHi: '#24392C',
  /** Gilt hairlines around panels and buttons. */
  line: '#8A7350',
  text: P.cream,
  textDim: P.champagne,
  textMute: '#8C7B5C',
  chips: P.sage,
  mult: P.rose,
  /** The MULT box: garnet fill, cream text. The CHIPS box: sage fill, ink text. */
  multFill: P.garnet,
  onMult: P.cream,
  onChips: P.ink,
  gold: P.brass,
  goldEdge: P.paleGold,
  win: P.sage,
  lose: P.rose,
  cardFace: P.cream,
  cardEdge: P.antiqueGold,
  cardShadow: '#000000',
  accent: P.brass,
  dangerBg: '#2E1413',
  /** The Dealer card back's garnet ground. */
  dealerBack: '#3A1513',
  /** The San Juan Islands card back's sea. */
  chartSea: '#132A3A',
  /** The Street card back's asphalt. */
  asphalt: '#1D1E23',
  dangerEdge: P.garnet,
  /** Behind full-screen overlays, and (lighter) behind the hand-guide sheet. */
  scrim: 'rgba(12,11,13,0.92)',
  scrimLight: 'rgba(12,11,13,0.8)',
  /** The background, fully see-through: where a gradient from it fades out. */
  bgClear: 'rgba(21,19,22,0)',
} as const;

/** Four-colour deck, dark enough to read on the cream card face. */
export const suitColors: Record<Suit, string> = { spades: P.ink, hearts: P.garnet, clubs: '#22573A', diamonds: '#8A6430' };

export const rarityColors: Record<Rarity, { bg: string; edge: string; label: string }> = {
  common: { bg: '#24392C', edge: P.antiqueGold, label: 'Common' },
  uncommon: { bg: '#1E4030', edge: P.sage, label: 'Uncommon' },
  rare: { bg: '#3E1817', edge: P.rose, label: 'Rare' },
  epic: { bg: '#352A18', edge: P.brass, label: 'Epic' },
  legendary: { bg: '#3D3218', edge: P.paleGold, label: 'Legendary' },
};

/** Card variant looks: Foil adds Mult (rose), Neon adds Chips (sage), Holo both (gold). */
export const variantStyles: Record<string, { edge: string; glow: string; tag: string; sheen?: [string, string, string] }> = {
  foil: { edge: P.rose, glow: P.garnet, tag: 'FOIL', sheen: ['rgba(224,122,110,0)', 'rgba(246,235,211,0.55)', 'rgba(224,122,110,0)'] },
  neon: { edge: P.sage, glow: P.sage, tag: 'NEON' },
  holo: { edge: P.brass, glow: P.paleGold, tag: 'HOLO', sheen: ['rgba(200,166,108,0)', 'rgba(239,216,173,0.65)', 'rgba(134,184,154,0)'] },
  brass: { edge: '#B08A4A', glow: '#B08A4A', tag: 'BRASS' },
  copper: { edge: '#B8683E', glow: '#B8683E', tag: 'COPPER' },
  lucky: { edge: P.sage, glow: '#4F8F5F', tag: 'LUCKY', sheen: ['rgba(134,184,154,0)', 'rgba(239,216,173,0.45)', 'rgba(134,184,154,0)'] },
  royal: { edge: P.paleGold, glow: P.brass, tag: 'ROYAL', sheen: ['rgba(239,216,173,0)', 'rgba(239,216,173,0.6)', 'rgba(200,166,108,0)'] },
  inferno: { edge: '#D9583F', glow: P.garnet, tag: 'INFERNO', sheen: ['rgba(224,122,110,0)', 'rgba(255,190,120,0.55)', 'rgba(142,47,43,0)'] },
  gilded: { edge: '#F3D27A', glow: '#F3D27A', tag: 'GILDED', sheen: ['rgba(243,210,122,0)', 'rgba(255,244,200,0.8)', 'rgba(243,210,122,0)'] },
};

/** Milestone frames, and the seal on the copy that earns one. */
export const frameColors = {
  silver: { ring: '#D6DAE0', glow: 'rgba(214,218,224,0.7)' },
  gold: { ring: '#E9C46A', glow: 'rgba(233,196,106,0.9)' },
} as const;

export const burstColors = [P.brass, P.paleGold, P.sage, P.cream, P.rose];

/** For DIDs and recovery phrases. */
export const monoFont = Platform.select({ ios: 'Menlo', default: 'monospace' });

/** Deco corners: nearly square. Playing cards keep their own rounding. */
export const radius = 4;

/** Display faces for the logo and titles. Loaded by the root layout. */
export const titleFonts = { PlayfairDisplay_700Bold, PlayfairDisplay_900Black };

/**
 * Spread last into a title's style. Each face carries its own weight (one
 * family per weight on SDK 57), so fontWeight is reset.
 */
export function titleStyle(weight: 'bold' | 'black' = 'bold'): TextStyle {
  // Playfair's default figures are old-style (a 10 reads like "1o"): ask for lining ones.
  return { fontFamily: weight === 'black' ? 'PlayfairDisplay_900Black' : 'PlayfairDisplay_700Bold', fontWeight: 'normal', fontVariant: ['lining-nums'] };
}

export function formatScore(n: number): string {
  return Math.floor(n).toLocaleString('en-US');
}

export function formatMult(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * Android (and some fonts) draw ♥ ♦ ♣ ♠ as colour emoji. Appending U+FE0E asks
 * for the text glyph, so suits take the card's colour and size. Display only:
 * game data and labels keep the plain characters.
 */
export function textGlyphs(text: string): string {
  return text.replace(/([♥♦♣♠])(?!\uFE0E)/g, '$1\uFE0E');
}
