/** Raise it when the terms change in a way players must agree to again. */
export const TERMS_VERSION = 1;

/** Whether the player agreed to the current terms (src/components/join-world.tsx asks). */
export const hasAgreed = (settings: { terms: number }) => settings.terms >= TERMS_VERSION;

/** The terms of use: the /terms page, and the join-world sheet (src/components/join-world.tsx). */
export const TERMS: { title: string; body: string }[] = [
  {
    title: 'BE DECENT',
    body: 'Other players see your name, your avatar and what you do in the shared World. Don’t use a name that is hateful, sexual, threatening, or pretends to be someone else.',
  },
  { title: 'PLAY FAIR', body: 'Don’t send fake scores, copy cards, fake your location, or disrupt the servers.' },
  { title: 'STAY SAFE OUTSIDE', body: 'Watch where you’re going, obey the law, and keep off private property. Don’t play while driving.' },
  {
    title: 'IF YOU BREAK THESE RULES',
    body: 'We can hide your name or block your identity from our servers. You can report and block players from their player screen.',
  },
  {
    title: 'CARDS HAVE NO MONEY VALUE',
    body: 'They can’t be bought, sold or exchanged for money. Keep your recovery phrase: we can’t restore an identity without it.',
  },
  { title: 'AS IT IS', body: 'STACKED is free and comes without warranties. The shared World may change or go offline. You need to be at least 13.' },
];
