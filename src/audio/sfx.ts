import { getSettings } from '@/storage/settings';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * Sound effects. Small pools of preloaded players so rapid scoring steps can
 * overlap. Respects the in-app sound setting and the iOS silent switch, and
 * mixes with whatever music the player already has on.
 */
const SOURCES = {
  select: require('@/../assets/sounds/select.wav'),
  deselect: require('@/../assets/sounds/deselect.wav'),
  discard: require('@/../assets/sounds/discard.wav'),
  play: require('@/../assets/sounds/play.wav'),
  'chip-0': require('@/../assets/sounds/chip-0.wav'),
  'chip-1': require('@/../assets/sounds/chip-1.wav'),
  'chip-2': require('@/../assets/sounds/chip-2.wav'),
  'chip-3': require('@/../assets/sounds/chip-3.wav'),
  'chip-4': require('@/../assets/sounds/chip-4.wav'),
  'chip-5': require('@/../assets/sounds/chip-5.wav'),
  'chip-6': require('@/../assets/sounds/chip-6.wav'),
  'chip-7': require('@/../assets/sounds/chip-7.wav'),
  mult: require('@/../assets/sounds/mult.wav'),
  xmult: require('@/../assets/sounds/xmult.wav'),
  total: require('@/../assets/sounds/total.wav'),
  upgrade: require('@/../assets/sounds/upgrade.wav'),
  clear: require('@/../assets/sounds/clear.wav'),
  lose: require('@/../assets/sounds/lose.wav'),
  contribute: require('@/../assets/sounds/contribute.wav'),
  lucky: require('@/../assets/sounds/lucky.wav'),
  shatter: require('@/../assets/sounds/shatter.wav'),
} as const;

export type Sound = keyof typeof SOURCES;
// One player per sound: each is short, and on Android every player is a (hidden) media session.
const players = new Map<Sound, AudioPlayer>();
let ready = false;

function init() {
  if (ready) return;
  ready = true;
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
}

function player(name: Sound): AudioPlayer {
  let p = players.get(name);
  if (!p) {
    p = createAudioPlayer(SOURCES[name]);
    players.set(name, p);
  }
  return p;
}

export function playSound(name: Sound, volume = 1): void {
  if (!getSettings().sound) return;
  try {
    init();
    const p = player(name);
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // Audio must never break the game.
  }
}

/** The n-th chip in a scoring sequence plays a step higher. */
export function playChip(index: number): void {
  playSound(`chip-${Math.min(7, Math.max(0, index))}` as Sound, 0.9);
}

/** Create the players for the sounds used while scoring, so the first hand isn't late. */
export function preloadSounds(): void {
  if (!getSettings().sound) return;
  try {
    init();
    (['select', 'play', 'chip-0', 'chip-1', 'chip-2', 'mult', 'total'] as Sound[]).forEach(player);
  } catch {
    // ignore
  }
}
