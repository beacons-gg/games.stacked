import { accountFromMnemonic, createRecoveryPhrase } from '@beaconsgg/identity';
import { describe, expect, it } from 'vitest';
import { normalizePhrase, phraseAccountDid } from '../phrase';

describe('recovery phrase input', () => {
  const phrase = createRecoveryPhrase();
  const did = accountFromMnemonic(phrase).did;

  it('accepts a phrase however it was pasted', () => {
    const numbered = phrase
      .split(' ')
      .map((w, i) => `${i + 1}. ${w.toUpperCase()}`)
      .join('\n');
    expect(normalizePhrase(`  ${numbered}  `)).toBe(phrase);
    expect(phraseAccountDid(numbered)).toBe(did);
  });

  it('says what is wrong with a bad phrase', () => {
    expect(() => phraseAccountDid('one two three')).toThrow(/12 or 24 words; this has 3/);
    const typo = phrase.split(' ');
    typo[0] = 'notaword';
    expect(() => phraseAccountDid(typo.join(' '))).toThrow(/valid recovery phrase/);
  });
});
