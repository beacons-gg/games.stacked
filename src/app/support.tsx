/**
 * Help and contact. A route, so it's the same page in the app and on the web
 * build (https://stacked.beacons.gg/support, the App Store's support URL).
 */
import { InfoSection, P } from '@/components/info-section';
import { Screen, text } from '@/components/layout';
import { Button } from '@/components/ui';
import { buildLabel } from '@/hooks/use-ota';
import { emailSupport, SUPPORT_EMAIL } from '@/utils/contact';
import Constants from 'expo-constants';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Platform, Text } from 'react-native';

const ISSUES_URL = 'https://github.com/beacons-gg/games.stacked/issues';

export default function SupportScreen() {
  const [noMail, setNoMail] = useState(false);
  const version = buildLabel(Constants.expoConfig?.version);

  const write = async () => {
    const sent = await emailSupport('STACKED support', `\n\n—\nVersion: ${version}\nDevice: ${Platform.OS} ${String(Platform.Version ?? '')}`);
    setNoMail(!sent);
  };

  return (
    <Screen kicker="STACKED" title="Support" intro="Questions, problems, or a player to report: we read everything.">
      <InfoSection title="CONTACT">
        <P>Email {SUPPORT_EMAIL}. Say what happened and, for a problem, the version below.</P>
        <Button label="Email support" variant="secondary" onPress={write} />
        {noMail ? (
          <Text style={text.note} selectable>
            If no email opened, write to {SUPPORT_EMAIL} from any email account.
          </Text>
        ) : null}
        <P>
          Bugs and ideas can also go on GitHub:{' '}
          <Link href={ISSUES_URL} target="_blank" style={text.link}>
            STACKED issues
          </Link>
          . Never post your recovery phrase anywhere.
        </P>
        <Text style={text.small} selectable>
          Version: {version}
        </Text>
      </InfoSection>

      <InfoSection title="A NEW PHONE, OR A LOST ONE">
        <P>
          Your cards belong to your Beacon identity, and its recovery phrase is the only way to bring it to another device. On a
          phone, write it down from{' '}
          <Link href="/identity" style={text.link}>
            Your identity
          </Link>{' '}
          → Show recovery phrase. In a browser it’s shown once, when the identity is created.
        </P>
        <P>
          On the new device, open Your identity and enter the phrase: under Use a different identity, or Restore when there’s no
          identity there yet. We can’t recover an identity without its phrase: we never have it.
        </P>
      </InfoSection>

      <InfoSection title="IS THIS A CRYPTO WALLET?">
        <P>
          No. The recovery phrase backs up a signing key, the way STACKED knows a card or a score is yours. There’s no blockchain, no
          tokens and nothing to buy, and cards can’t be sold or traded for money.
        </P>
      </InfoSection>

      <InfoSection title="A PLAYER WITH AN OFFENSIVE NAME">
        <P>
          Tap their name in a challenge or raid feed. Block hides their name and avatar on your device; Report sends us their ID so
          we can block them from our servers.
        </P>
      </InfoSection>

      <InfoSection title="DELETING YOUR DATA">
        <P>
          Your identity → Delete my identity clears your name and avatar on our servers and deletes everything STACKED keeps on
          your device. The{' '}
          <Link href="/privacy" style={text.link}>
            privacy policy
          </Link>{' '}
          says what’s kept where.
        </P>
      </InfoSection>
    </Screen>
  );
}
