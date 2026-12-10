import { normalizePhrase, phraseAccountDid } from '@/beacon/phrase';
import { cleanName, getProfile, MAX_NAME_LENGTH, nameProblem, publishProfile, type PlayerProfile } from '@/beacon/profiles';
import { lastIdentityDid, useBeacon } from '@/hooks/use-beacon';
import { playerName, usePlayerProfile } from '@/hooks/use-profile';
import { loadSettings, updateSettings, useSettings } from '@/storage/settings';
import { colors, monoFont, radius, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import type { Wallet } from '@beaconsgg/identity';
import * as Clipboard from 'expo-clipboard';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, AvatarChoice, AVATAR_EMOJI, draftProfile } from './avatar';
import { HelpPart } from './help';
import { text } from './layout';
import { Sheet } from './sheet';
import { hasAgreed, TERMS, TERMS_VERSION } from './terms';
import { Button } from './ui';

/**
 * Asks for what a World action needs, then resolves with the wallet to sign it
 * with (null if the player says not now). `then` says what happens next, under
 * the sheet's button ("then into the raid").
 */
type JoinWorld = (then?: string) => Promise<Wallet | null>;

const JoinWorldContext = createContext<JoinWorld>(async () => null);

/**
 * The way into every World action that other players see or that's signed
 * (start or join a raid, add a run to a challenge, claim a reward, drop or take
 * a card, claim a cache, report a player). A player who agreed to the terms and
 * has an identity ready goes straight through. Otherwise one sheet does it all:
 * name and avatar, the terms, and in a browser the passphrase (then the
 * recovery phrase, once), or just the passphrase to unlock a browser that knows
 * them. Google Play requires the terms for anything players share.
 */
export const useJoinWorld = () => use(JoinWorldContext);

/** Quick picks in the sheet's one row; the rest open behind "+N". */
const QUICK = 6;

/** Said wherever an identity can't be kept: a browser page that isn't served over HTTPS. */
export const NO_SECURE_STORAGE = 'This browser can’t keep an identity here: open STACKED over HTTPS.';

export function JoinWorldProvider({ children }: { children: ReactNode }) {
  const beacon = useBeacon();
  const agreed = hasAgreed(useSettings());
  // The action waiting on the sheet, and what to say it does next; null while the sheet is closed.
  const [asking, setAsking] = useState<{ then?: string } | null>(null);
  const answer = useRef<((w: Wallet | null) => void) | null>(null);
  // Creating a browser identity, or showing its recovery phrase: it can't be shown again, so no "Not now".
  const [stuck, setStuck] = useState(false);
  // The ask below runs after awaits: it reads the identity as it is then, not as it was when called.
  const beaconRef = useRef(beacon);
  useEffect(() => {
    beaconRef.current = beacon;
  }, [beacon]);

  const finish = useCallback((w: Wallet | null) => {
    setAsking(null);
    setStuck(false);
    answer.current?.(w);
    answer.current = null;
  }, []);

  const ask = useCallback<JoinWorld>(async (then) => {
    // Already asking for another action (two taps): that one goes on, this one doesn't.
    if (answer.current) return null;
    const [settings, probed] = await Promise.all([loadSettings(), beaconRef.current.probe()]);
    // requireWallet locks a browser session that's about to expire, so the sheet asks to unlock.
    // `probed` covers a phone whose identity was still loading (a phone's key never expires;
    // a browser's probe never makes one ready, it starts locked).
    const b = beaconRef.current;
    const w = b.requireWallet() ?? (b.status === 'unknown' && !b.needsPassphrase ? probed : null);
    if (w && hasAgreed(settings)) return w;
    setAsking({ then });
    return new Promise<Wallet | null>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  return (
    <JoinWorldContext value={ask}>
      {children}
      <Sheet visible={!!asking} onClose={stuck ? undefined : () => finish(null)} closeLabel="Not now" closeVariant="ghost">
        {/* Mounted per opening, so every ask starts clean. */}
        {asking ? <JoinSheet then={asking.then} agreed={agreed} stick={setStuck} onDone={finish} /> : null}
      </Sheet>
    </JoinWorldContext>
  );
}

function JoinSheet({ then, agreed, stick, onDone }: { then?: string; agreed: boolean; stick: (stuck: boolean) => void; onDone: (w: Wallet) => void }) {
  const beacon = useBeacon();
  const [mode, setMode] = useState<'setup' | 'restore'>('setup');
  const [phrase, setPhrase] = useState<{ words: string; wallet: Wallet } | null>(null);
  // Unlocked or restored: a player who agreed before goes straight on; anyone else picks their name next.
  const haveIdentity = (w: Wallet) => (agreed ? onDone(w) : setMode('setup'));

  if (phrase) return <PhraseStep words={phrase.words} then={then} onDone={() => onDone(phrase.wallet)} />;
  if (beacon.status === 'unsupported') {
    return (
      <>
        <Text style={text.kicker}>THE WORLD</Text>
        <Text style={text.bad}>{NO_SECURE_STORAGE}</Text>
      </>
    );
  }
  if (mode === 'restore') return <RestoreStep onBack={() => setMode('setup')} onRestored={haveIdentity} />;
  // A browser that knows the player needs its passphrase first.
  if (beacon.status === 'locked') return <UnlockStep then={agreed ? then : undefined} onUnlocked={haveIdentity} onRestore={() => setMode('restore')} />;
  return <SetupStep then={then} stick={stick} onPhrase={(words, wallet) => setPhrase({ words, wallet })} onDone={onDone} onRestore={() => setMode('restore')} />;
}

/** A sign-in action's failure (a wrong passphrase, a bad phrase), once it has finished. */
function BeaconError() {
  const { error, status } = useBeacon();
  return error && status !== 'working' ? <Text style={text.bad}>{error}</Text> : null;
}

/** First time: who you are to other players, the terms, and in a browser the passphrase. */
function SetupStep({
  then,
  stick,
  onPhrase,
  onDone,
  onRestore,
}: {
  then?: string;
  stick: (stuck: boolean) => void;
  onPhrase: (words: string, wallet: Wallet) => void;
  onDone: (w: Wallet) => void;
  onRestore: () => void;
}) {
  const beacon = useBeacon();
  const did = beacon.wallet?.account.did ?? null;
  const profile = usePlayerProfile(did, 0);
  // null: untouched, so it follows the profile (it may load, or a restored identity may bring one).
  const [name, setName] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  // For someone with no avatar yet: one of the quick picks, so it's there to change.
  const [fallbackEmoji] = useState(() => `emoji:${AVATAR_EMOJI[Math.floor(Math.random() * QUICK)]}`);
  const [allEmoji, setAllEmoji] = useState(false);
  const [pass, setPass] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);

  const shownName = name ?? profile?.name ?? '';
  const shownAvatar = avatar ?? profile?.avatar ?? fallbackEmoji;
  const draft = draftProfile(shownName, shownAvatar, profile);
  // A browser with no identity yet makes one here (a locked one unlocks first, in UnlockStep).
  const create = beacon.needsPassphrase && (beacon.status === 'none' || beacon.status === 'working');
  const choices = [...(profile?.avatar?.startsWith('image:') ? [profile.avatar] : []), ...AVATAR_EMOJI.map((e) => `emoji:${e}`)];
  const row = choices.slice(0, QUICK);
  // The picked one always shows in the row, even if it's one of the rest.
  const quick = row.includes(shownAvatar) ? row : [shownAvatar, ...row.slice(0, -1)];

  const working = busy || beacon.status === 'working';
  const canJoin = !working && (!create || pass.length >= 8);

  const join = async () => {
    // Also reached by Enter in the passphrase field, so the button's checks are made here too.
    if (!canJoin) return;
    const refused = nameProblem(shownName);
    if (refused) return setProblem(refused);
    setBusy(true);
    setProblem(null);
    // Closing now would lose a new browser identity's recovery phrase: it's shown next, and only once.
    if (create) stick(true);
    let words: string | null = null;
    try {
      let wallet = beacon.requireWallet();
      // An identity made just now has no profile anywhere yet: nothing to look up.
      let fresh = !wallet;
      if (create) {
        const made = await beacon.createWithPassphrase(pass);
        wallet = made?.wallet ?? null;
        words = made?.mnemonic ?? null;
      } else if (!wallet && !beacon.needsPassphrase) wallet = await beacon.createNative();
      else fresh = false;
      if (!wallet) return; // the reason is in beacon.error, shown below
      // Only publish what changed: the servers may hold a newer profile from another device or game.
      let saved = true;
      try {
        const current: PlayerProfile | null = fresh ? null : profile !== undefined ? profile : await getProfile(wallet.account.did);
        // Untouched fields keep what the servers have (the profile may not have loaded when the player tapped).
        const next = { name: name ?? current?.name ?? '', avatar: avatar ?? current?.avatar ?? fallbackEmoji };
        if (cleanName(next.name) !== (current?.name ?? '') || next.avatar !== (current?.avatar ?? null)) {
          saved = (await publishProfile(wallet, next)).saved > 0;
        }
      } catch {
        saved = false;
      }
      // A new browser identity goes on to its recovery phrase anyway: it can't be shown later. The name can be set again.
      if (!saved && !words) return setProblem('Couldn’t reach our servers. Check your connection and try again.');
      haptic.success();
      updateSettings({ terms: TERMS_VERSION });
      if (words) onPhrase(words, wallet);
      else onDone(wallet);
    } finally {
      setBusy(false);
      if (!words) stick(false);
    }
  };

  return (
    <>
      <View style={styles.head}>
        <Text style={text.kicker}>BEFORE YOU JOIN THE WORLD</Text>
        <Text style={styles.title} accessibilityRole="header">
          Who’s at the table?
        </Text>
      </View>
      <View style={styles.who}>
        <Avatar did={did ?? ''} profile={draft} size={64} />
        <TextInput
          style={[styles.input, styles.name]}
          value={shownName}
          onChangeText={setName}
          maxLength={MAX_NAME_LENGTH}
          placeholder={did ? playerName(did, null) : 'Your name'}
          placeholderTextColor={colors.textMute}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel="Your name"
        />
      </View>
      <View style={allEmoji ? styles.grid : styles.row} accessibilityRole="radiogroup" accessibilityLabel="Your avatar">
        {(allEmoji ? choices : quick).map((a) => (
          <AvatarChoice key={a} size={36} selected={a === shownAvatar} onPress={() => setAvatar(a)} label={a.startsWith('image:') ? 'Your photo' : a.slice(6)}>
            {a.startsWith('image:') ? <Avatar did={did ?? ''} profile={profile} size={30} /> : <Text style={styles.emoji}>{a.slice(6)}</Text>}
          </AvatarChoice>
        ))}
        {allEmoji ? null : (
          <AvatarChoice size={36} selected={false} onPress={() => setAllEmoji(true)} label="More avatars">
            <Text style={styles.more}>+{choices.length - quick.length}</Text>
          </AvatarChoice>
        )}
      </View>
      <Text style={text.small}>
        {shownName.trim() || !did ? '' : `Leave the name empty to be ${playerName(did, null)}. `}Other players see this in raids, challenges and stacks. Change it any time.
      </Text>

      {create ? (
        <>
          <Text style={styles.label}>PASSPHRASE FOR THIS BROWSER</Text>
          <PassInput value={pass} onChange={setPass} onSubmit={join} />
          <Text style={text.small}>You’ll type it when you come back. 8 or more characters.</Text>
        </>
      ) : null}

      {reading ? (
        <>
          <Text style={text.small}>By joining, you agree to these terms:</Text>
          {TERMS.map((t) => (
            <HelpPart key={t.title} title={t.title}>
              {t.body}
            </HelpPart>
          ))}
        </>
      ) : (
        <Text style={text.small}>
          By joining, you agree to the{' '}
          {/* Read here, not on the /terms page: the sheet would cover it. */}
          <Text style={text.link} accessibilityRole="button" onPress={() => setReading(true)}>
            Terms of use
          </Text>
          .
        </Text>
      )}

      {problem ? <Text style={text.bad}>{problem}</Text> : <BeaconError />}
      <Button
        label={working ? 'JOINING…' : 'JOIN THE WORLD'}
        sublabel={then}
        size="lg"
        disabled={!canJoin}
        onPress={join}
      />
      {create ? <Button label="I have a recovery phrase" variant="ghost" onPress={onRestore} /> : null}
    </>
  );
}

/** A browser coming back: only the passphrase. */
function UnlockStep({ then, onUnlocked, onRestore }: { then?: string; onUnlocked: (w: Wallet) => void; onRestore: () => void }) {
  const beacon = useBeacon();
  const [pass, setPass] = useState('');
  const [did, setDid] = useState<string | null>(null);
  useEffect(() => {
    lastIdentityDid().then(setDid);
  }, []);
  const profile = usePlayerProfile(did);
  const working = beacon.status === 'working';
  const unlock = async () => {
    if (working || !pass) return;
    const w = await beacon.unlock(pass);
    if (w) onUnlocked(w);
  };
  return (
    <>
      <Text style={text.kicker}>WELCOME BACK</Text>
      {did ? (
        <View style={styles.who}>
          <Avatar did={did} profile={profile} size={48} />
          <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
            {playerName(did, profile)}
          </Text>
        </View>
      ) : (
        <Text style={text.body}>Enter your passphrase to unlock your identity in this browser.</Text>
      )}
      <PassInput value={pass} onChange={setPass} onSubmit={unlock} placeholder="Passphrase" />
      <BeaconError />
      <Button label={working ? 'UNLOCKING…' : 'UNLOCK'} sublabel={then} size="lg" disabled={working || !pass} onPress={unlock} />
      <Button label="Use a recovery phrase instead" variant="ghost" onPress={onRestore} />
    </>
  );
}

/**
 * A browser bringing an identity from another device or Beacon game (a phone
 * switches on the Identity screen). Then the sheet carries on.
 */
function RestoreStep({ onBack, onRestored }: { onBack: () => void; onRestored: (w: Wallet) => void }) {
  const beacon = useBeacon();
  const [words, setWords] = useState('');
  const [pass, setPass] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const working = beacon.status === 'working';
  const canRestore = !working && pass.length >= 8 && normalizePhrase(words).split(' ').length >= 12;
  const restore = async () => {
    if (!canRestore) return;
    try {
      phraseAccountDid(words); // says what's wrong with a mistyped phrase, which the vault can't
    } catch (err) {
      return setProblem(err instanceof Error ? err.message : String(err));
    }
    setProblem(null);
    const w = await beacon.restore(words, pass);
    if (w) onRestored(w);
  };
  return (
    <>
      <Text style={text.kicker}>YOUR RECOVERY PHRASE</Text>
      <Text style={text.body}>Enter the 12 or 24 words to play as that identity here.</Text>
      <TextInput
        style={[styles.input, styles.words]}
        multiline
        value={words}
        onChangeText={(t) => {
          setWords(t);
          setProblem(null);
        }}
        placeholder="12 or 24 words, separated by spaces"
        placeholderTextColor={colors.textMute}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        importantForAutofill="no"
        accessibilityLabel="Recovery phrase"
      />
      <Text style={styles.label}>NEW PASSPHRASE FOR THIS BROWSER</Text>
      <PassInput value={pass} onChange={setPass} onSubmit={restore} />
      {problem ? <Text style={text.bad}>{problem}</Text> : <BeaconError />}
      <Button
        label={working ? 'Restoring…' : 'Restore identity'}
        disabled={!canRestore}
        onPress={restore}
      />
      <Button label="Back" variant="ghost" onPress={onBack} />
    </>
  );
}

/** Browser only, right after the identity is made: the recovery phrase, shown this once. */
function PhraseStep({ words, then, onDone }: { words: string; then?: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <View style={styles.head}>
        <Text style={text.kicker}>ONE LAST THING</Text>
        <Text style={styles.title} accessibilityRole="header">
          Your recovery phrase
        </Text>
      </View>
      <Text style={text.body}>The only way back to your identity and cards on another browser. We never see it, and it won’t be shown again.</Text>
      <PhraseWords phrase={words} />
      <Button
        label={copied ? 'Copied' : 'Copy the words'}
        variant="ghost"
        style={{ alignSelf: 'flex-start' }}
        onPress={async () => {
          await Clipboard.setStringAsync(words);
          setCopied(true);
        }}
      />
      <Pressable
        onPress={() => {
          haptic.select();
          setSaved((s) => !s);
        }}
        accessibilityRole="checkbox"
        aria-checked={saved}
        style={styles.check}
        hitSlop={6}
      >
        <View style={[styles.box, saved && styles.boxOn]}>{saved ? <Text style={styles.tick}>✓</Text> : null}</View>
        <Text style={text.body}>I’ve written it down</Text>
      </Pressable>
      <Button label="CONTINUE" sublabel={then} size="lg" disabled={!saved} onPress={onDone} />
    </>
  );
}

/** A recovery phrase, numbered, three words to a row. */
export function PhraseWords({ phrase }: { phrase: string }) {
  return (
    <View style={styles.phrase}>
      {phrase.split(' ').map((w, i) => (
        <Text key={i} style={styles.word} selectable>
          <Text style={styles.wordNum}>{i + 1}. </Text>
          {w}
        </Text>
      ))}
    </View>
  );
}

function PassInput({ value, onChange, onSubmit, placeholder }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <View style={[styles.input, styles.pass]}>
      <TextInput
        style={styles.passText}
        secureTextEntry={!shown}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textMute}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Passphrase"
      />
      <Pressable onPress={() => setShown((s) => !s)} accessibilityRole="button" hitSlop={10}>
        <Text style={styles.show}>{shown ? 'HIDE' : 'SHOW'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 2 },
  title: { color: colors.text, fontSize: 24, ...titleStyle() },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  emoji: { fontSize: 19 },
  more: { color: colors.textDim, fontSize: 12, fontWeight: '900' },
  label: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: -6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    padding: 10,
    color: colors.text,
    backgroundColor: colors.bgDeep,
    fontSize: 16,
  },
  // minWidth: a browser's text field won't shrink below its default width otherwise.
  name: { flex: 1, minWidth: 0 },
  words: { minHeight: 76, textAlignVertical: 'top' },
  pass: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 0 },
  passText: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  show: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  phrase: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, borderRadius: radius, backgroundColor: colors.bgDeep },
  word: { width: '33.33%', paddingVertical: 5, color: colors.text, fontSize: 15, fontFamily: monoFont },
  wordNum: { color: colors.textMute, fontSize: 12 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 22, height: 22, borderRadius: 3, borderWidth: 2, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.panelHi },
  tick: { color: colors.gold, fontSize: 14, fontWeight: '900' },
});
