/** The app's line icons: thin gilt strokes, drawn on a 24 grid, in the colour they're given. */
import type { ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

const glyphs = {
  /** Three fanned cards: the Play tab. */
  play: (
    <G {...line}>
      <Rect x={3} y={6.5} width={8} height={12} rx={1} transform="rotate(-14 7 12.5)" />
      <Rect x={8} y={4.5} width={8} height={12} rx={1} />
      <Rect x={13} y={6.5} width={8} height={12} rx={1} transform="rotate(14 17 12.5)" />
    </G>
  ),
  /** A card with a diamond: the Cards tab. */
  cards: (
    <G {...line}>
      <Rect x={5} y={3} width={14} height={18} rx={1.2} />
      <Rect x={7.5} y={5.5} width={9} height={13} rx={0.6} opacity={0.6} />
      <Path d="M12 8.5l2.4 3.5-2.4 3.5-2.4-3.5z" fill="currentColor" />
    </G>
  ),
  /** A compass: the World tab. */
  world: (
    <G {...line}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 3.8l2.2 8.2L12 20.2 9.8 12z" fill="currentColor" stroke="none" />
      <Path d="M3.8 12l8.2-1.6L20.2 12 12 13.6z" opacity={0.7} />
    </G>
  ),
  /** A player in an octagon: the You tab. */
  you: (
    <G {...line}>
      <Path d="M8.5 2.5h7l5 5v9l-5 5h-7l-5-5v-9z" />
      <Circle cx={12} cy={10} r={3} />
      <Path d="M7 17.5c1.2-2.3 2.9-3.4 5-3.4s3.8 1.1 5 3.4" />
    </G>
  ),
  /** A card going out: cards you shared. */
  share: (
    <G {...line}>
      <Rect x={4} y={5} width={10} height={14} rx={1} />
      <Path d="M13 12h8M18 9l3 3-3 3" strokeLinecap="round" />
    </G>
  ),
  /** A shield with a tick: card backup. */
  shield: (
    <G {...line}>
      <Path d="M12 2.5l8 3v6c0 5-3.4 9-8 10.5C7.4 20.5 4 16.5 4 11.5v-6z" />
      <Path d="M8.5 12l2.5 2.5 4.5-5" />
    </G>
  ),
  /** A key: the recovery phrase. */
  key: (
    <G {...line}>
      <Circle cx={8} cy={12} r={4} />
      <Path d="M12 12h9M18 12v3M21 12v2.5" />
    </G>
  ),
  sound: (
    <G {...line}>
      <Path d="M4 9h4l5-4v14l-5-4H4z" />
      <Path d="M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" strokeLinecap="round" />
    </G>
  ),
  bell: (
    <G {...line}>
      <Path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z" />
      <Path d="M10 20a2 2 0 0 0 4 0" />
    </G>
  ),
  /** An open book: how to play. */
  book: (
    <G {...line}>
      <Path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z" />
      <Path d="M12 6v14" />
    </G>
  ),
  /** A pack with a star: the Daily Pack. */
  pack: (
    <G {...line} strokeWidth={1.5}>
      <Path d="M5 3h14v18H5z" />
      <Path d="M5 7h14M5 17h14" />
      <Path d="M12 9l1.3 2.7 3 .3-2.2 2 .6 2.9L12 15.5l-2.7 1.4.6-2.9-2.2-2 3-.3z" fill="currentColor" stroke="none" />
    </G>
  ),
  /** Nested diamonds: objectives. */
  objectives: (
    <G {...line} strokeWidth={1.5}>
      <Path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z" />
      <Path d="M12 6.5l5.5 5.5-5.5 5.5L6.5 12z" />
      <Path d="M12 10l2 2-2 2-2-2z" fill="currentColor" />
    </G>
  ),
  /** Time left, or until something is ready. */
  clock: (
    <G {...line} strokeWidth={2}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3.5 2" strokeLinecap="round" />
    </G>
  ),
  /** A best score. */
  trophy: (
    <G>
      <Path d="M7 4h10v4a5 5 0 0 1-10 0z" fill="currentColor" />
      <Path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" fill="none" stroke="currentColor" strokeWidth={2} />
      <Path d="M10 14h4v3h2v3H8v-3h2z" fill="currentColor" />
    </G>
  ),
  /** A stepped Deco front with a door: Street Deal. */
  street: (
    <G {...line}>
      <Path d="M4 21V10l4-3V4h8v3l4 3v11z" />
      <Path d="M10 21v-5h4v5M8 11h2M14 11h2" />
    </G>
  ),
  /** The House, crowned: raids. */
  raid: (
    <G {...line}>
      <Path d="M4 21V11l8-6 8 6v10z" />
      <Path d="M9 4.5 10.5 2 12 3.5 13.5 2 15 4.5" strokeLinecap="round" />
      <Path d="M9.5 21v-5.5h5V21" />
    </G>
  ),
  /** A stack of cards, one more going on: card stacks. */
  stack: (
    <G {...line}>
      <Rect x={5} y={7} width={14} height={14} rx={1} />
      <Path d="M7 5h10M9 3h6" />
      <Path d="M12 11v6M9 14h6" strokeLinecap="round" />
    </G>
  ),
  /** A chest: card caches. */
  cache: (
    <G {...line}>
      <Path d="M3 10a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v10H3z" />
      <Path d="M3 12h18" />
      <Path d="M10.5 11h3v3.5h-3z" fill="currentColor" />
    </G>
  ),
  /** A pennant: community challenges. */
  flag: (
    <G {...line}>
      <Path d="M5 21V3" strokeLinecap="round" />
      <Path d="M5 4h13l-3 4 3 4H5" />
    </G>
  ),
  /** Cross hairs: back to where you are. */
  locate: (
    <G {...line}>
      <Circle cx={12} cy={12} r={6.5} />
      <Circle cx={12} cy={12} r={2} fill="currentColor" />
      <Path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" strokeLinecap="round" />
    </G>
  ),
  /** A map pin: how far. */
  pin: (
    <Path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 4.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 1 0 0-5.2z" fill="currentColor" fillRule="evenodd" />
  ),
  /** A raid pass. */
  ticket: (
    <G {...line}>
      <Path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z" />
      <Path d="M9 7v10" strokeDasharray="1.6 1.6" />
    </G>
  ),
  /** Two heads: how many players. */
  party: (
    <G {...line}>
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M3 20a6 6 0 0 1 12 0" />
      <Path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.5a6 6 0 0 1 3.5 5.5" strokeLinecap="round" />
    </G>
  ),
  /** An arrow coming round: rounds in a run. */
  rounds: (
    <G {...line} strokeLinecap="round">
      <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <Path d="M18 3v4h-4" />
    </G>
  ),
  /** A QR code: a cache's posted code. */
  qr: (
    <G {...line}>
      <Rect x={3.5} y={3.5} width={6.5} height={6.5} />
      <Rect x={14} y={3.5} width={6.5} height={6.5} />
      <Rect x={3.5} y={14} width={6.5} height={6.5} />
      <Path d="M14 14h3v3h-3zM17 17h3.5v3.5H17z" fill="currentColor" />
    </G>
  ),
  /** One card: a reward. */
  card: (
    <G {...line}>
      <Rect x={6} y={3} width={12} height={18} rx={1.5} />
    </G>
  ),
} satisfies Record<string, ReactNode>;

export type DecoIconName = keyof typeof glyphs;

export function DecoIcon({ name, size = 24, color }: { name: DecoIconName; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" color={color}>
      {glyphs[name]}
    </Svg>
  );
}
