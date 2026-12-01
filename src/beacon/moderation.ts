import { DataSet, englishDataset, englishRecommendedTransformers, pattern, RegExpMatcher } from 'obscenity';

/**
 * What STACKED won't show from a player's public profile: offensive names
 * and avatars. Profiles are signed by the player and any Beacon game can set
 * them, so this runs on what's shown, not only on what's saved here.
 *
 * Obscenity's English set catches spelling tricks (leetspeak, look-alike
 * letters, repeated letters, words run together). The extra terms cover the
 * game's first players (Dutch) and hate names the English set leaves out.
 * Obscenity collapses repeated letters before matching, so the patterns are
 * written with them collapsed too (`fliker`).
 */
const EXTRA: { word: string; patterns: ReturnType<typeof pattern>[] }[] = [
  { word: 'kanker', patterns: [pattern`kanker`] },
  { word: 'tering', patterns: [pattern`|tering`] },
  { word: 'tyfus', patterns: [pattern`tyfus`, pattern`tiefus`] },
  { word: 'klootzak', patterns: [pattern`klootzak`, pattern`klotzak`] },
  { word: 'hoer', patterns: [pattern`|hoer|`, pattern`|hoeren`] },
  { word: 'kut', patterns: [pattern`|kut|`, pattern`|kutwijf`, pattern`|kutje`] },
  { word: 'lul', patterns: [pattern`|lul|`] },
  { word: 'neuk', patterns: [pattern`|neuk`] },
  { word: 'flikker', patterns: [pattern`fliker`] },
  { word: 'mongool', patterns: [pattern`|mongool|`, pattern`|mongol|`] },
  { word: 'hitler', patterns: [pattern`hitler`] },
  { word: 'nazi', patterns: [pattern`|nazi`] },
];

const dataset = new DataSet<{ originalWord: string }>().addAll(englishDataset);
for (const { word, patterns } of EXTRA) {
  dataset.addPhrase((phrase) => patterns.reduce((p, pat) => p.addPattern(pat), phrase.setMetadata({ originalWord: word })));
}

const matcher = new RegExpMatcher({ ...dataset.build(), ...englishRecommendedTransformers });

/** "f u c k" or "f.u.c.k" as "fuck": runs of single letters joined, longer words left as they are. */
function joinSpelledOut(text: string): string {
  return text.split(/[^\p{L}\p{N}]+/u).reduce((out, word, i, words) => {
    const glue = word.length === 1 && words[i - 1]?.length === 1 ? '' : ' ';
    return out ? out + glue + word : word;
  }, '');
}

/** Emoji that are offensive on their own. */
const BAD_EMOJI = ['🖕'];

/** True when a name (or any short public text) contains an offensive word. */
export function isOffensive(text: string): boolean {
  return matcher.hasMatch(text) || matcher.hasMatch(joinSpelledOut(text));
}

/**
 * True when an emoji avatar is fine to show: emoji only (no letters or
 * digits spelling something out) and none of the offensive ones.
 */
export function isAcceptableEmoji(emoji: string): boolean {
  if (!emoji || /[\p{L}\p{N}]/u.test(emoji)) return false;
  return !BAD_EMOJI.some((bad) => emoji.includes(bad));
}
