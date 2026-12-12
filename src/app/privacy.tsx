/**
 * STACKED's privacy policy. A route, so it's the same page in the app and on
 * the web build (https://stacked.beacons.gg/privacy, the App Store's privacy
 * policy URL). Keep it true to the code: when what leaves the device
 * changes, change this page and its date in the same pull request.
 */
import { SupportEmail } from '@/components/contact';
import { InfoSection, LinkRow, P } from '@/components/info-section';
import { Screen, text } from '@/components/layout';
import { Link } from 'expo-router';

const PRIVACY_UPDATED = '11 December 2026';

export default function PrivacyScreen() {
  return (
    <Screen kicker="STACKED" title="Privacy policy" intro={`Last updated ${PRIVACY_UPDATED}.`}>
      <InfoSection title="THE SHORT VERSION">
        <P>
          STACKED has no accounts: no email, no password, no sign-in. It shows no ads, runs no analytics and doesn’t track you
          across apps or websites. We don’t sell anything about you.
        </P>
        <P>
          Arcade play stays on your device. The shared World (challenges, raids, card stacks and caches) runs on our servers, and
          other players see your name, avatar and what you do there. You can delete all of it from{' '}
          <Link href="/identity" style={text.link}>
            Your identity
          </Link>
          .
        </P>
      </InfoSection>

      <InfoSection title="WHO WE ARE">
        <P>
          STACKED is made by NorthCtrl LLC (beacons.gg), which also runs the Beacon servers the game uses. Questions about this policy or your data:{' '}
          <SupportEmail />.
        </P>
      </InfoSection>

      <InfoSection title="ON YOUR DEVICE ONLY">
        <P>
          Your Beacon identity’s keys and recovery phrase: in the iPhone keychain or Android keystore, or in a browser encrypted
          with your passphrase. They never leave the device unless you copy the phrase yourself.
        </P>
        <P>
          Your settings, and the rough area (about 100 m) where you last looked for things nearby, so the map opens there.
        </P>
        <P>
          With backup off: your cards, deck, progress and the players you blocked too. With backup on (it is unless you turn it off),
          they’re also kept in your backup, below.
        </P>
      </InfoSection>

      <InfoSection title="WHAT GOES TO OUR SERVERS">
        <P>
          Your public profile: your identity’s ID (a public key, not your name or phone number), and the name and avatar you choose.
          Other players and other Beacon games can read it. Leave the name empty to show a generated one.
        </P>
        <P>
          What you do in the World, signed with your ID: scores you add to challenges and raids, cards you drop in stacks and win
          from them, and caches you claim. Other players see these with your name.
        </P>
        <P>
          Location, only when you use the World: to find things nearby, the app sends the map squares within about 25 miles of you,
          not your position. When you drop a card in a new stack or start a raid, it’s placed, publicly, at the centre of your map
          square (about 150 m across). Checking that you’re close enough to a cache, stack or raid happens on your device.
          Street Deal sends nothing: the day’s cards and which blocks you can reach are worked out on your device.
        </P>
        <P>
          Your backup, unless you turn it off on the Your identity screen: the cards you got from packs and stacks, the cards you
          dropped, your deck, progress and achievements, Arcade bests, raid passes, the caches you claimed from, the players you
          blocked and the version of the terms you agreed to. It’s encrypted on your device with your identity’s key before it’s sent, so we can’t read it. Our
          servers see your ID, that it’s STACKED’s, its size and when it was saved. It brings your cards back when you restore your
          identity on a new device, and keeps your devices in step. Anyone who has your recovery phrase can open it, so keep the
          phrase safe. A backup no device opens for two years is deleted.
        </P>
        <P>
          Like any internet service, our servers see your IP address when you connect. We use it to run the service and stop abuse,
          not to identify you.
        </P>
      </InfoSection>

      <InfoSection title="REPORTS AND EMAIL">
        <P>
          When you report a player, the report goes to our servers’ moderators, signed with your ID: the reason and note you
          give, the player’s ID, and the name their profile shows. The reported player isn’t told. We keep a report while it’s
          open, and for 180 days after we close it.
        </P>
        <P>
          When you email us, we get what you send: your email address and your message. We use it to answer you, and to act on
          a report.
        </P>
      </InfoSection>

      <InfoSection title="OTHER SERVICES">
        <P>
          Map tiles come from OpenFreeMap, which sees your IP address and which part of the map you look at. App updates come from
          Expo (EAS Update), which sees your IP address, your app version and a random number for this installation. If an update
          crashes, STACKED tells Expo which one and the error. Apple and Google handle downloads under their own policies.
        </P>
      </InfoSection>

      <InfoSection title="PERMISSIONS">
        <P>
          Location: only while you use STACKED, when you tap something that needs it, and while the Street Deal screen is open, to
          show the blocks you can reach as you walk. Never in the background.
        </P>
        <P>Camera: only to scan the QR code at a card cache. The picture stays on your device and isn’t saved.</P>
        <P>
          Notifications, if you turn them on: your pack is ready, new objectives are up, a card you dropped was won (found when
          STACKED checks your stacks, while it’s open). STACKED makes them on your device; nothing is sent to a server to deliver
          them.
        </P>
        <P>STACKED doesn’t read your contacts, photos, microphone or motion data.</P>
      </InfoSection>

      <InfoSection title="DELETING YOUR DATA">
        <P>
          Delete my identity, on the Your identity screen, deletes your backup, clears your name and avatar on our servers and
          deletes your identity and everything STACKED keeps on your device.
        </P>
        <P>
          Turning backup off, on the same screen, deletes your backup from our servers, for all your devices. The cards on your
          devices are kept.
        </P>
        <P>
          Scores you added and cards you dropped stay in the game for other players, signed by your ID but with no name. To have
          them removed, or for a copy of what we hold or any other request about your data, email <SupportEmail /> with your
          identity’s ID (on the Your identity screen). If you’ve uninstalled STACKED,{' '}
          <Link href="/support" style={text.link}>
            Support
          </Link>{' '}
          says what to send instead.
        </P>
      </InfoSection>

      <InfoSection title="CHILDREN">
        <P>STACKED isn’t made for children under 13, and we don’t knowingly collect anything from them.</P>
      </InfoSection>

      <InfoSection title="CHANGES">
        <P>When this policy changes, this page and its date change with it.</P>
      </InfoSection>
      <LinkRow>
        <Link href="/terms" style={text.link}>
          Terms of use
        </Link>
        <Link href="/support" style={text.link}>
          Support
        </Link>
      </LinkRow>
    </Screen>
  );
}
