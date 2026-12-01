import { accountFromMnemonic } from '@beaconsgg/identity';

/**
 * A recovery phrase as typed or pasted: any case, extra spaces, line breaks,
 * numbered lists ("1. word 2. word"). The SDK wants lowercase words separated
 * by single spaces.
 */
export function normalizePhrase(input: string): string {
  return input.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
}

/**
 * The account DID a recovery phrase belongs to, without storing anything, so
 * the player can see who they're switching to before they do. Throws on a
 * phrase that isn't a valid BIP39 phrase.
 */
export function phraseAccountDid(mnemonic: string): string {
  const words = normalizePhrase(mnemonic);
  const n = words.split(' ').length;
  if (n !== 12 && n !== 24) throw new Error(`A recovery phrase has 12 or 24 words; this has ${n}.`);
  try {
    return accountFromMnemonic(words).did;
  } catch {
    throw new Error('That isn’t a valid recovery phrase. Check the spelling of each word.');
  }
}
