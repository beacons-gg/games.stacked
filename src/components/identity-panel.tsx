import { useBeacon } from '@/hooks/use-beacon';
import { colors, radius, monoFont } from '@/theme';
import { playerName, usePlayerProfile } from '@/hooks/use-profile';
import { Avatar } from './avatar';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Panel } from './ui';

function SignedIn({ did }: { did: string }) {
  const profile = usePlayerProfile(did);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Avatar did={did} profile={profile} size={22} />
      <Text style={styles.signed} numberOfLines={1}>
        Playing as {playerName(did, profile)} <Text style={styles.manage}>· Identity ›</Text>
      </Text>
    </View>
  );
}

/**
 * Creates, unlocks or shows the player's Beacon identity. No username, no
 * password database: a key on this device (native) or a passphrase-encrypted
 * recovery phrase in this browser (web).
 */
export function IdentityPanel({ reason, hideReady }: { reason: string; /** Render nothing once ready (the screen shows the identity itself). */ hideReady?: boolean }) {
  const beacon = useBeacon();
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [phrase, setPhrase] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [mnemonic, setMnemonic] = useState('');

  useEffect(() => {
    beacon.probe();
  }, [beacon]);

  if (phrase) {
    return (
      <Panel style={styles.panel}>
        <Text style={styles.h}>SAVE YOUR RECOVERY PHRASE</Text>
        <Text style={styles.p}>
          This is the only way to get your identity back on another browser or if this one is cleared. It will not be
          shown again.
        </Text>
        <Text selectable style={styles.phrase}>
          {phrase}
        </Text>
        <Button label="I've saved it" onPress={() => setPhrase(null)} />
      </Panel>
    );
  }

  const { status, wallet, error } = beacon;
  if (status === 'ready' && wallet) {
    if (hideReady) return null;
    return (
      <Pressable onPress={() => router.push('/identity')} accessibilityRole="link" hitSlop={8}>
        <SignedIn did={wallet.account.did} />
      </Pressable>
    );
  }

  const busy = status === 'working' || status === 'unknown';
  return (
    <Panel style={styles.panel}>
      <Text style={styles.h}>YOUR BEACON IDENTITY</Text>
      <Text style={styles.p}>{reason}</Text>

      {status === 'unsupported' ? (
        <Text style={styles.err}>This browser can’t keep an identity here: open STACKED over HTTPS.</Text>
      ) : importing ? (
        <>
          <TextInput
            style={[styles.input, { minHeight: 70 }]}
            multiline
            value={mnemonic}
            onChangeText={setMnemonic}
            placeholder="Recovery phrase (12 or 24 words)"
            placeholderTextColor={colors.textMute}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
          />
          {beacon.needsPassphrase ? (
            <TextInput style={styles.input} secureTextEntry value={pass} onChangeText={setPass} placeholder="New passphrase for this browser" placeholderTextColor={colors.textMute} />
          ) : null}
          <Button
            label="Restore identity"
            disabled={busy || (beacon.needsPassphrase && pass.length < 8) || mnemonic.trim().split(/\s+/).length < 12}
            onPress={() => beacon.restore(mnemonic, pass)}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setImporting(false)} />
        </>
      ) : !beacon.needsPassphrase ? (
        <>
          <Text style={styles.p}>No account or password: your key is created and kept securely on this device.</Text>
          <Button label="Create my identity" disabled={busy} onPress={beacon.createNative} />
          <Button label="I have a recovery phrase" variant="ghost" onPress={() => setImporting(true)} />
        </>
      ) : status === 'locked' ? (
        <>
          <Text style={styles.p}>Enter your passphrase to unlock your identity in this browser.</Text>
          <TextInput style={styles.input} secureTextEntry value={pass} onChangeText={setPass} placeholder="Passphrase" placeholderTextColor={colors.textMute} onSubmitEditing={() => beacon.unlock(pass)} />
          <Button label="Unlock" disabled={busy || !pass} onPress={() => beacon.unlock(pass)} />
          <Button label="Use a recovery phrase instead" variant="ghost" onPress={() => setImporting(true)} />
        </>
      ) : (
        <>
          <Text style={styles.p}>
            Choose a passphrase. It encrypts your identity in this browser; you’ll enter it when you come back.
          </Text>
          <TextInput style={styles.input} secureTextEntry value={pass} onChangeText={setPass} placeholder="Passphrase (8+ characters)" placeholderTextColor={colors.textMute} />
          <TextInput style={styles.input} secureTextEntry value={confirm} onChangeText={setConfirm} placeholder="Repeat passphrase" placeholderTextColor={colors.textMute} />
          <Button
            label="Create my identity"
            disabled={busy || pass.length < 8 || pass !== confirm}
            onPress={async () => setPhrase(await beacon.createWithPassphrase(pass))}
          />
          <Button label="I already have one" variant="ghost" onPress={() => setImporting(true)} />
        </>
      )}
      {error ? <Text style={styles.err}>{error}</Text> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8 },
  h: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  err: { color: colors.lose, fontSize: 13 },
  signed: { color: colors.win, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  manage: { color: colors.gold },
  phrase: {
    color: colors.gold,
    fontSize: 15,
    lineHeight: 24,
    padding: 12,
    borderRadius: radius,
    backgroundColor: colors.bgDeep,
    fontFamily: monoFont,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    padding: 10,
    color: colors.text,
    backgroundColor: colors.bgDeep,
  },
});
