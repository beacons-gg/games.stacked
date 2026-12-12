/**
 * The player's Beacon identity: who they are (the name and avatar in their
 * Beacon profile, editable here), backing up the recovery phrase,
 * and switching to another identity with a recovery phrase (from another
 * device, or from another Beacon game: the phrase is the identity, not the app).
 */
import { syncCollection } from '@/beacon/challenges';
import { SessionExpiredError } from '@/beacon/trust';
import { phraseAccountDid } from '@/beacon/phrase';
import { MAX_NAME_LENGTH, nameProblem, publishProfile } from '@/beacon/profiles';
import { Avatar, AvatarChoice, AVATAR_EMOJI, draftProfile, PlayerTag } from '@/components/avatar';
import { HelpButton, HelpPart } from '@/components/help';
import { NO_SECURE_STORAGE, PhraseWords, useJoinWorld } from '@/components/join-world';
import { Screen, text } from '@/components/layout';
import { hasAgreed } from '@/components/terms';
import { Button, Panel } from '@/components/ui';
import { answerBackup, setBackupOn, syncBackup, type BackupAnswer, type BackupStatus } from '@/backup/sync';
import { useBackupStatus } from '@/hooks/use-backup';
import { useBeacon } from '@/hooks/use-beacon';
import { loadAllCards } from '@/storage/collection';
import { formatAgo } from '@/world/challenges/activity';
import { playerName, usePlayerProfile } from '@/hooks/use-profile';
import { unblockPlayer, useBlockedPlayers } from '@/storage/blocked';
import { loadSettings } from '@/storage/settings';
import { haptic } from '@/utils/haptics';
import { colors, titleStyle, radius, monoFont } from '@/theme';
import { playerNickname } from '@/world';
import { plural } from '@/utils/names';
import { SupportEmail } from '@/components/contact';
import { LinkRow } from '@/components/info-section';
import * as Clipboard from 'expo-clipboard';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

const shortDid = (did: string) => `${did.slice(0, 14)}…${did.slice(-6)}`;

/** What the backup says now, and the question it asks when it needs the player. */
function backupLine(b: BackupStatus, now: number): { text: string; bad?: boolean; answers?: { label: string; answer: BackupAnswer | 'off' }[] } {
  if (b.syncing) return { text: 'Backing up…' };
  const last = b.savedAt ? ` Last backed up ${formatAgo(now - b.savedAt)}.` : '';
  switch (b.state) {
    case 'off':
      return { text: 'Backup is off. Cards from packs and stacks stay on this device only.' };
    case 'unavailable':
      return { text: 'Backup isn’t available yet: our server doesn’t keep backups.' };
    case 'waiting':
      return { text: 'Backup is on. It starts with your first cards.' };
    case 'saved':
      return { text: `Cards backed up ${formatAgo(now - (b.savedAt ?? now))}.` };
    case 'pending':
      return { text: `Backup waiting for the server.${last}` };
    case 'unknown':
      return { text: 'A server with your backup didn’t answer. Try again before you start over.', bad: true };
    case 'newer':
      return { text: 'Your backup is from a newer STACKED. Update the app to load it.', bad: true };
    case 'deleted':
      return {
        text: 'Your backup was deleted on another device. The cards on this device are kept: back them up again, or turn backup off.',
        bad: true,
        answers: [
          { label: 'Back up this device’s cards', answer: 'back-up-again' },
          { label: 'Turn backup off', answer: 'off' },
        ],
      };
    case 'revoked':
      return {
        text: 'Your last backup is from a device you removed. Use it?',
        bad: true,
        answers: [
          { label: 'Use it', answer: 'use-revoked' },
          { label: 'Start fresh', answer: 'start-fresh' },
        ],
      };
    case 'unreadable':
      return {
        text: 'A backup from a device you removed can’t be read, and is in the way.',
        bad: true,
        answers: [{ label: 'Back up without it', answer: 'skip-unreadable' }],
      };
  }
}

/** Cards from packs and stacks are backed up with the identity; World cards live with it on Beacon. Both come back here. */
function CardsPanel() {
  const beacon = useBeacon();
  const backup = useBackupStatus();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // A backup newer than `now` reads as just now.
  const line = backupLine(backup, now);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await fn();
      if (typeof done === 'string') setNote({ ok: true, text: done });
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      setNote({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>YOUR CARDS</Text>
      <Text style={styles.p}>
        Cards from packs and stacks, your deck and your progress are backed up with your identity, encrypted so only you can read
        them. Cards from challenges, caches and raids are kept with your identity on Beacon.
      </Text>
      <Text style={line.bad ? styles.warn : styles.p}>{line.text}</Text>
      {line.answers?.map((a) => (
        <Button
          key={a.answer}
          label={a.label}
          variant="secondary"
          disabled={busy || backup.syncing}
          onPress={() => {
            const answer = a.answer;
            if (answer === 'off') setConfirmOff(true);
            else act(() => answerBackup(answer));
          }}
        />
      ))}
      <Button
        label={busy ? 'Restoring…' : 'Restore my cards'}
        variant="secondary"
        disabled={busy || !beacon.wallet}
        onPress={() =>
          act(async () => {
            await Promise.all([syncCollection(beacon.wallet!), syncBackup()]);
            return `Your collection has ${plural((await loadAllCards()).length, 'card', 'cards')}.`;
          })
        }
      />
      {backup.state === 'unavailable' ? null : confirmOff && backup.state !== 'off' ? (
        <>
          <Text style={styles.warn}>
            Turning backup off deletes your backup from our server, for all your devices. The cards on your devices are kept.
          </Text>
          <Button
            label="Turn off and delete"
            variant="danger"
            disabled={busy}
            onPress={() => {
              setConfirmOff(false);
              act(() => setBackupOn(false));
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirmOff(false)} />
        </>
      ) : (
        <Button
          label={backup.state === 'off' ? 'Turn backup on' : 'Turn backup off'}
          variant="ghost"
          disabled={busy || backup.syncing}
          onPress={() => (backup.state === 'off' ? act(() => setBackupOn(true)) : setConfirmOff(true))}
        />
      )}
      {note ? <Text style={note.ok ? styles.ok : styles.err}>{note.text}</Text> : null}
    </Panel>
  );
}

function PhrasePanel() {
  const beacon = useBeacon();
  const [phrase, setPhrase] = useState<string | null>(null);
  if (beacon.needsPassphrase) {
    return (
      <Panel style={styles.gap}>
        <Text style={text.kicker}>RECOVERY PHRASE</Text>
        <Text style={styles.p}>In a browser it’s shown once, when the identity is created. With it, you can play as this identity on any device.</Text>
      </Panel>
    );
  }
  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>RECOVERY PHRASE</Text>
      <Text style={styles.p}>
        Write it down and never share it: anyone who has it can play as you. It’s the only way back if you lose this phone.
      </Text>
      {phrase ? (
        <>
          <PhraseWords phrase={phrase} />
          <Button label="Hide" variant="ghost" onPress={() => setPhrase(null)} />
        </>
      ) : (
        <Button
          label="Show recovery phrase"
          variant="secondary"
          onPress={async () => setPhrase((await beacon.revealPhrase()) ?? 'No recovery phrase found on this device.')}
        />
      )}
    </Panel>
  );
}


/** Who you are to other players: your name and avatar, saved to your Beacon profile on our servers. */
function ProfilePanel({ did }: { did: string }) {
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  // On this screen, always re-check: another device or Beacon game may have changed it.
  const profile = usePlayerProfile(did, 0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const nickname = playerNickname(did);

  const edit = async () => {
    // The first time, the join-world sheet asks for the name and avatar along with the terms.
    if (!hasAgreed(await loadSettings())) return joinWorld();
    setName(profile?.name ?? '');
    setAvatar(profile?.avatar ?? null);
    setNote(null);
    setProblem(null);
    setEditing(true);
  };

  const save = async () => {
    const wallet = beacon.requireWallet();
    if (!wallet) return setProblem('Unlock your identity first.');
    const refused = nameProblem(name);
    if (refused) return setProblem(refused);
    setSaving(true);
    setProblem(null);
    try {
      const r = await publishProfile(wallet, { name, avatar });
      if (!r.saved) {
        setProblem('Couldn’t reach our servers. Check your connection and try again.');
      } else {
        haptic.success();
        setEditing(false);
        setNote(r.saved < r.servers ? `Saved to ${r.saved} of ${r.servers} servers.` : 'Saved to your Beacon profile.');
      }
    } catch (err) {
      setProblem(err instanceof Error && /server/i.test(err.message) ? 'Couldn’t reach our servers. Try again in a moment.' : 'Couldn’t save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const preview = editing ? draftProfile(name, avatar, profile) : profile;

  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>PLAYING AS</Text>
      <View style={styles.who}>
        <Avatar did={did} profile={preview} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.big} numberOfLines={1}>
            {playerName(did, preview)}
          </Text>
          <Text style={text.small}>
            {editing
              ? 'How other players will see you.'
              : profile === undefined
              ? 'Checking our servers for your profile…'
              : profile?.name
                ? 'Your name in every Beacon game.'
                : 'A generated name. Pick your own below.'}
          </Text>
        </View>
      </View>

      {editing ? (
        <>
          <Text style={styles.label}>NAME</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            maxLength={MAX_NAME_LENGTH}
            placeholder={nickname}
            placeholderTextColor={colors.textMute}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            accessibilityLabel="Your name"
          />
          <Text style={text.small}>Leave it empty to be {nickname}.</Text>
          <Text style={styles.label}>AVATAR</Text>
          <View style={styles.emojiGrid}>
            {profile?.avatar?.startsWith('image:') ? (
              <AvatarChoice selected={avatar === profile.avatar} onPress={() => setAvatar(profile.avatar)} label="Your photo">
                <Avatar did={did} profile={profile} size={30} />
              </AvatarChoice>
            ) : null}
            <AvatarChoice selected={avatar === null} onPress={() => setAvatar(null)} label="No avatar">
              <Text style={styles.initial}>{Array.from(playerName(did, preview))[0]?.toUpperCase()}</Text>
            </AvatarChoice>
            {AVATAR_EMOJI.map((e) => (
              <AvatarChoice key={e} selected={avatar === `emoji:${e}`} onPress={() => setAvatar(`emoji:${e}`)} label={e}>
                <Text style={styles.emoji}>{e}</Text>
              </AvatarChoice>
            ))}
          </View>
          <Text style={text.small}>Other players see your name and avatar in community challenges and raids.</Text>
          <Button label={saving ? 'Saving…' : 'Save profile'} disabled={saving} onPress={save} />
          <Button label="Cancel" variant="ghost" disabled={saving} onPress={() => setEditing(false)} />
        </>
      ) : (
        <Button label="Edit name and avatar" variant="secondary" onPress={edit} disabled={profile === undefined} />
      )}
      {note ? <Text style={styles.ok}>{note}</Text> : null}
      {problem ? <Text style={styles.err}>{problem}</Text> : null}

      <Text style={styles.monoSmall} selectable>
        {did}
      </Text>
      <Button
        label={copied ? 'Copied' : 'Copy ID'}
        variant="ghost"
        style={{ alignSelf: 'flex-start' }}
        onPress={async () => {
          await Clipboard.setStringAsync(did);
          setCopied(true);
        }}
      />
    </Panel>
  );
}

function SwitchPanel() {
  const beacon = useBeacon();
  const current = beacon.wallet?.account.did ?? null;
  const [input, setInput] = useState('');
  const [pass, setPass] = useState('');
  const [candidate, setCandidate] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const busy = beacon.status === 'working';

  const check = () => {
    setDone(null);
    try {
      setCandidate(phraseAccountDid(input));
      setProblem(null);
    } catch (err) {
      setCandidate(null);
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  const doSwitch = async () => {
    if (!candidate) return;
    if (await beacon.restore(input, pass)) {
      setDone(`You’re now ${candidateName}. Your cards and profile are being restored from Beacon.`);
      setInput('');
      setPass('');
      setCandidate(null);
    }
  };

  const same = candidate !== null && candidate === current;
  // Looked up on our servers as soon as the phrase checks out: they may already have a profile.
  const candidateProfile = usePlayerProfile(candidate, 0);
  const currentProfile = usePlayerProfile(current);
  const candidateName = candidate ? playerName(candidate, candidateProfile) : '';
  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>USE A DIFFERENT IDENTITY</Text>
      <Text style={styles.p}>Enter a recovery phrase to play as that identity here.</Text>
      <TextInput
        style={[styles.input, { minHeight: 76 }]}
        multiline
        value={input}
        onChangeText={(t) => {
          setInput(t);
          setCandidate(null);
          setProblem(null);
        }}
        placeholder="12 or 24 words, separated by spaces"
        placeholderTextColor={colors.textMute}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        importantForAutofill="no"
      />
      {beacon.needsPassphrase ? (
        <TextInput
          style={styles.input}
          secureTextEntry
          value={pass}
          onChangeText={setPass}
          placeholder="New passphrase for this browser (8+ characters)"
          placeholderTextColor={colors.textMute}
        />
      ) : null}

      {candidate !== null && !same && candidateProfile === undefined ? <Text style={text.small}>Checking our servers for this identity’s profile…</Text> : null}
      {candidate === null ? (
        <Button label="Check phrase" variant="secondary" disabled={!input.trim()} onPress={check} />
      ) : same ? (
        <Text style={styles.ok}>That’s already your identity on this device.</Text>
      ) : (
        <>
          <Text style={styles.p}>
            This phrase belongs to <Text style={styles.name}>{candidateName}</Text>{' '}
            <Text style={styles.monoSmall}>({shortDid(candidate)})</Text>.
          </Text>
          {current ? (
            <Text style={styles.warn}>
              Switching replaces {playerName(current, currentProfile)} on this device. Save its recovery phrase first, or you won’t be
              able to switch back.
            </Text>
          ) : null}
          <Button
            label={busy ? 'Switching…' : `Switch to ${candidateName}`}
            disabled={busy || (beacon.needsPassphrase && pass.length < 8)}
            onPress={doSwitch}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setCandidate(null)} />
        </>
      )}
      {problem ? <Text style={styles.err}>{problem}</Text> : null}
      {beacon.error && !problem ? <Text style={styles.err}>{beacon.error}</Text> : null}
      {done ? <Text style={styles.ok}>{done}</Text> : null}
    </Panel>
  );
}

/** No identity here yet, or a locked browser: the join-world sheet makes or unlocks it. */
function JoinPanel() {
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const locked = beacon.status === 'locked';
  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>{locked ? 'LOCKED' : 'NO IDENTITY YET'}</Text>
      <Text style={styles.p}>
        {beacon.status === 'unsupported'
          ? NO_SECURE_STORAGE
          : locked
            ? 'Enter your passphrase to use your identity in this browser.'
            : `Pick a name and avatar to join the World.${beacon.needsPassphrase ? ' Already have an identity? Bring it with its recovery phrase.' : ''}`}
      </Text>
      {beacon.status === 'unsupported' ? null : <Button label={locked ? 'UNLOCK' : 'JOIN THE WORLD'} onPress={() => joinWorld()} />}
    </Panel>
  );
}

/** Players blocked on this device, to unblock. Shown only when there are some. */
function BlockedPanel() {
  const blocked = useBlockedPlayers();
  if (!blocked.length) return null;
  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>BLOCKED PLAYERS</Text>
      {blocked.map((did) => (
        <View key={did} style={styles.who}>
          <View style={{ flex: 1 }}>
            <PlayerTag did={did} style={text.body} />
          </View>
          <Button label="Unblock" variant="ghost" onPress={() => unblockPlayer(did)} />
        </View>
      ))}
    </Panel>
  );
}

/**
 * Delete the identity and everything with it (App Store guideline 5.1.1(v)):
 * the name and avatar on our servers, the keys, cards and progress on this
 * device. Two steps, with the recovery phrase pointed out before the last.
 */
function DeletePanel() {
  const beacon = useBeacon();
  const [step, setStep] = useState<'idle' | 'confirm' | 'deleting' | 'unreachable' | 'locked' | 'failed'>('idle');
  const where = beacon.needsPassphrase ? 'this browser' : 'this phone';
  const canForce = step === 'unreachable' || step === 'locked';
  const error = {
    unreachable: `Couldn’t reach every server to delete your backup and clear your name and avatar. Try again, or delete from ${where} only. Servers that were reached already show you without a name: if you cancel, set it again above.`,
    locked: `Unlock your identity above first, so your backup and your name and avatar can be cleared from our servers. Or delete from ${where} only.`,
    failed: `Couldn’t delete everything on ${where}. Try again.`,
  }[step as string];

  const remove = async (evenIfNotCleared: boolean) => {
    setStep('deleting');
    try {
      // On success the app starts again; only a refusal comes back here.
      const r = await beacon.deleteIdentity(evenIfNotCleared);
      if (r !== 'deleted') setStep(r);
    } catch {
      setStep('failed');
    }
  };

  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker}>DELETE YOUR IDENTITY</Text>
      {step === 'idle' ? (
        <>
          <Text style={text.body}>Remove your name, avatar and backup from our servers, and your identity, cards and progress from {where}.</Text>
          <Button label="Delete my identity" variant="danger" onPress={() => setStep('confirm')} />
        </>
      ) : (
        <>
          <Text style={text.body}>
            This deletes your name, avatar and card backup on our servers, and your identity, cards, progress and settings on {where}.
          </Text>
          <Text style={text.body}>
            Cards you dropped in stacks and scores you added to challenges and raids stay in the game for other players, signed by
            your identity’s ID but with no name.
          </Text>
          <Text style={text.note}>
            {beacon.needsPassphrase
              ? 'Only your recovery phrase can bring this identity and its cards back. There’s no other copy.'
              : 'Only your recovery phrase (above) can bring this identity and its cards back. Save it first if you might want them again.'}
          </Text>
          {error ? <Text style={text.bad}>{error}</Text> : null}
          <Button
            label={step === 'deleting' ? 'Deleting…' : canForce || step === 'failed' ? 'Try again' : 'Delete everything'}
            variant="danger"
            disabled={step === 'deleting'}
            onPress={() => remove(false)}
          />
          {canForce ? <Button label={`Delete from ${where} only`} variant="secondary" onPress={() => remove(true)} /> : null}
          <Button label="Cancel" variant="ghost" disabled={step === 'deleting'} onPress={() => setStep('idle')} />
        </>
      )}
    </Panel>
  );
}

/** What a Beacon identity is, for the few who want to know: behind the screen's "?". */
function IdentityHelp({ needsPassphrase }: { needsPassphrase: boolean }) {
  return (
    <HelpButton title="Your identity">
      <HelpPart title="WHAT IT IS">
        Your Beacon identity is how STACKED knows a card or a score is yours.{' '}
        {needsPassphrase
          ? 'In a browser it’s kept under a passphrase you choose.'
          : 'On a phone, STACKED makes one the first time you open it, or you bring yours with its recovery phrase.'}{' '}
        No account, no email, no password.
      </HelpPart>
      <HelpPart title="NOT A CRYPTO WALLET">
        It’s a signing key. There’s no blockchain, no tokens and nothing to buy, and cards can’t be sold or traded for money.
      </HelpPart>
      <HelpPart title="THE RECOVERY PHRASE">
        Its 12 or 24 words are the identity itself: anyone who has them can play as you, and only they bring your cards to a new
        device. The same phrase works in every Beacon game. We never have it, so we can’t recover it.
      </HelpPart>
      <HelpPart title="YOUR NAME AND AVATAR">
        They’re in your public Beacon profile on our servers, and other players see them in challenges and raids. Leave the name
        empty to show a generated one.
      </HelpPart>
    </HelpButton>
  );
}

export default function IdentityScreen() {
  const beacon = useBeacon();
  useEffect(() => {
    beacon.probe();
  }, [beacon]);
  const did = beacon.wallet?.account.did ?? null;
  return (
    <Screen kicker="BEACON" title="Your identity" intro="How other players see you, and the key that owns your cards." right={<IdentityHelp needsPassphrase={beacon.needsPassphrase} />}>

          {beacon.status === 'unknown' ? <Text style={styles.p}>…</Text> : beacon.status === 'ready' || beacon.status === 'working' ? null : <JoinPanel />}

          {/* Kept mounted while a switch is in progress ('working'), so its result is shown. */}
          {did && (beacon.status === 'ready' || beacon.status === 'working') ? (
            <>
              <ProfilePanel did={did} />
              <PhrasePanel />
              <CardsPanel />
              <SwitchPanel />
            </>
          ) : null}
          <BlockedPanel />
          {/* Stays mounted while unlocking ('working'), so the delete flow carries on after. */}
          {beacon.status === 'ready' || beacon.status === 'locked' || beacon.status === 'working' ? <DeletePanel /> : null}
          <LinkRow>
            <Link href="/terms" style={text.link}>
              Terms
            </Link>
            <Link href="/privacy" style={text.link}>
              Privacy policy
            </Link>
            <Link href="/support" style={text.link}>
              Support
            </Link>
            <SupportEmail />
          </LinkRow>
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { color: colors.textDim, fontSize: 14, lineHeight: 21 },
  gap: { gap: 8 },
  big: { color: colors.gold, fontSize: 24, ...titleStyle() },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginTop: 4 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  emoji: { fontSize: 22 },
  initial: { color: colors.gold, fontSize: 18, fontWeight: '900' },
  name: { color: colors.gold, fontWeight: '900' },
  monoSmall: { color: colors.textMute, fontSize: 11, fontFamily: monoFont },
  warn: { color: colors.gold, fontSize: 13, lineHeight: 19 },
  ok: { color: colors.win, fontSize: 13, fontWeight: '700' },
  err: { color: colors.lose, fontSize: 13 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    padding: 10,
    color: colors.text,
    backgroundColor: colors.bgDeep,
    textAlignVertical: 'top',
  },
});
