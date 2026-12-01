import { describe, expect, it } from 'vitest';
import { ADJECTIVES, ANIMALS } from '@/world';
import { isAcceptableEmoji, isOffensive } from '../moderation';
import { nameProblem } from '../profiles';

describe('moderation', () => {
  it('catches offensive names, spelling tricks included', () => {
    for (const name of ['fuck', 'FuCk you', 'f u c k', 'f.u.c.k', 'fuuuuck', 'sh1t', 'b!tch', 'motherfucker', 'ʃṳ𝒸𝗄']) {
      expect(isOffensive(name), name).toBe(true);
    }
  });

  it('catches the extra terms (Dutch, hate names)', () => {
    for (const name of ['kanker', 'KANKERLIJER', 'tering', 'tyfus', 'klootzak', 'hoer', 'kutwijf', 'lul', 'flikker', 'Hitler']) {
      expect(isOffensive(name), name).toBe(true);
    }
  });

  it('leaves ordinary names alone', () => {
    for (const name of ['Zoe', 'Grape Ape', 'Hoera', 'Catering Carl', 'Scunthorpe', 'Assassin', 'Lullaby', 'Kutya', 'Dickens', 'Analyst', 'Shitake', 'Cockburn', 'Sussex', 'Mongolia', 'Hans de Vries', 'A B Cee', 'Nazir', 'Nazia', 'Neukom', 'Teringa', 'Whitler']) {
      expect(isOffensive(name), name).toBe(false);
    }
  });

  it('never flags a generated nickname', () => {
    for (const adjective of ADJECTIVES) {
      for (const animal of ANIMALS) expect(isOffensive(`${adjective} ${animal}`), `${adjective} ${animal}`).toBe(false);
    }
  });

  it('accepts emoji avatars, not letters or rude ones', () => {
    expect(isAcceptableEmoji('🦊')).toBe(true);
    expect(isAcceptableEmoji('🇳🇱')).toBe(true);
    expect(isAcceptableEmoji('👨‍👩‍👧')).toBe(true);
    expect(isAcceptableEmoji('🖕')).toBe(false);
    expect(isAcceptableEmoji('🖕🏽')).toBe(false);
    expect(isAcceptableEmoji('FUCK')).toBe(false);
    expect(isAcceptableEmoji('🦊a')).toBe(false);
    expect(isAcceptableEmoji('🇫🇺🇨🇰')).toBe(false);
    expect(isAcceptableEmoji('🅵🆄🅲🅺')).toBe(false);
    expect(isAcceptableEmoji('🄵🅄🄲🄺')).toBe(false);
    expect(isAcceptableEmoji('')).toBe(false);
  });

  it('refuses an offensive name on save, but not an empty one', () => {
    expect(nameProblem('  Sh1t​ ')).toMatch(/isn’t allowed/);
    expect(nameProblem('Zoe')).toBeNull();
    expect(nameProblem('')).toBeNull();
  });
});
