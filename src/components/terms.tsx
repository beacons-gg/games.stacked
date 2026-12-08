import { loadSettings, updateSettings } from '@/storage/settings';
import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react';
import { Text } from 'react-native';
import { HelpPart } from './help';
import { P } from './info-section';
import { text } from './layout';
import { Sheet } from './sheet';
import { Button } from './ui';

/** Raise it when the terms change in a way players must agree to again. */
const TERMS_VERSION = 1;

/** The terms of use: the /terms page, and the sheet below. */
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

const TermsContext = createContext<() => Promise<boolean>>(async () => false);

/**
 * Asks the player to agree to the terms before they do something other players
 * see: save a name or avatar, drop a card, start or join a raid, add a run to a
 * challenge. Resolves true once they agree (straight away if they did before),
 * false if they don't. Google Play requires it for anything players share.
 */
export const useAgreeToTerms = () => use(TermsContext);

export function TermsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const answer = useRef<((agreed: boolean) => void) | null>(null);

  const ask = useCallback(async () => {
    if ((await loadSettings()).terms >= TERMS_VERSION) return true;
    answer.current?.(false);
    setReading(false);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  const close = (agreed: boolean) => {
    if (agreed) updateSettings({ terms: TERMS_VERSION });
    setOpen(false);
    answer.current?.(agreed);
    answer.current = null;
  };

  return (
    <TermsContext value={ask}>
      {children}
      <Sheet visible={open} onClose={() => close(false)} closeLabel="Not now">
        <Text style={text.title} accessibilityRole="header">
          Before you join the World
        </Text>
        <P>Other players will see your name, your avatar and what you do here. Be decent, play fair, and watch where you’re going.</P>
        {/* Read here, not on the /terms page: the sheet would cover it. */}
        {reading ? (
          <>
            <P>By continuing, you agree to these terms:</P>
            {TERMS.map((t) => (
              <HelpPart key={t.title} title={t.title}>
                {t.body}
              </HelpPart>
            ))}
          </>
        ) : (
          <P>
            By continuing, you agree to the{' '}
            <Text style={text.link} accessibilityRole="button" onPress={() => setReading(true)}>
              Terms of use
            </Text>
            .
          </P>
        )}
        <Button label="I AGREE" size="lg" onPress={() => close(true)} />
      </Sheet>
    </TermsContext>
  );
}
