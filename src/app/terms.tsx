/**
 * STACKED's terms of use. A route, so it's the same page in the app and on the
 * web build (https://stacked.beacons.gg/terms). Players agree to them once, when
 * they join the World (src/components/join-world.tsx; the text is in
 * src/components/terms.tsx).
 */
import { SupportEmail } from '@/components/contact';
import { InfoSection, LinkRow, P } from '@/components/info-section';
import { Screen, text } from '@/components/layout';
import { TERMS } from '@/components/terms';
import { Link } from 'expo-router';

const TERMS_UPDATED = '7 December 2026';

export default function TermsScreen() {
  return (
    <Screen kicker="STACKED" title="Terms of use" intro={`Last updated ${TERMS_UPDATED}.`}>
      {TERMS.map((t) => (
        <InfoSection key={t.title} title={t.title}>
          <P>{t.body}</P>
        </InfoSection>
      ))}
      <InfoSection title="WHO WE ARE">
        <P>
          STACKED is made by NorthCtrl LLC (beacons.gg). Questions: <SupportEmail />.
        </P>
      </InfoSection>
      <LinkRow>
        <Link href="/privacy" style={text.link}>
          Privacy policy
        </Link>
        <Link href="/support" style={text.link}>
          Support
        </Link>
      </LinkRow>
    </Screen>
  );
}
