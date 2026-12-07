/**
 * Development-only Beacon smoke test screen. Not part of the game: it exists to
 * validate the SDK on each platform (iOS, Android, desktop and mobile web),
 * including the real key storage each one will use.
 */
import { platformKeyStore, usesPassphraseVault } from '@/beacon/key-store';
import { runSmoke, type SmokeStep } from '@/beacon/smoke';
import { WORLD_CONFIG } from '@/world/config';
import { HOME } from '@/utils/navigation';
import { Button, Panel } from '@/components/ui';
import { colors, monoFont } from '@/theme';
import { isWrongPassphrase, loadOrCreateWallet, passphraseVault } from '@beaconsgg/client-sdk';
import type { Wallet } from '@beaconsgg/identity';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const VAULT_KEY = 'stacked.vault';
const DEFAULT_SERVER = WORLD_CONFIG.servers[0];

export default function BeaconSmoke() {
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER);
  const [passphrase, setPassphrase] = useState('');
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletInfo, setWalletInfo] = useState<string>('');
  const [mnemonic, setMnemonic] = useState<string | null>(null);
  const [steps, setSteps] = useState<SmokeStep[]>([]);
  const [busy, setBusy] = useState(false);

  const timed = async <T,>(label: string, fn: () => Promise<T>) => {
    const t0 = Date.now();
    const value = await fn();
    setWalletInfo(`${label} in ${Date.now() - t0} ms`);
    return value;
  };

  const openIdentity = async () => {
    setBusy(true);
    try {
      if (!usesPassphraseVault) {
        setWallet(await timed('Loaded or created wallet (secure store)', () => loadOrCreateWallet(platformKeyStore)));
        return;
      }
      if (!globalThis.crypto?.subtle) {
        setWalletInfo('No WebCrypto: the vault needs HTTPS or localhost.');
        return;
      }
      const vault = passphraseVault({ store: platformKeyStore, key: VAULT_KEY });
      if (await vault.hasSaved()) {
        setWallet(await timed('Unlocked vault (new 7-day session key)', () => vault.unlock(passphrase)));
      } else {
        const created = await timed('Created vault identity', () => vault.create(passphrase));
        setMnemonic(created.mnemonic);
        setWallet(created.wallet);
      }
    } catch (err) {
      setWalletInfo(isWrongPassphrase(err) ? 'Wrong passphrase' : `Error: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setSteps([]);
    await runSmoke({ serverUrl, player: wallet ?? undefined, log: (s) => setSteps((prev) => [...prev, s]) });
    setBusy(false);
  };

  const expires = wallet?.auth.expires;
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Button label="‹ Back" variant="ghost" onPress={() => router.replace(HOME)} />
          <Text style={styles.title}>Beacon smoke test</Text>
          <Text style={styles.dim}>
            Platform: {Platform.OS}. Identity: {usesPassphraseVault ? 'passphrase vault (web)' : 'secure store (native)'}.
          </Text>

          <Panel style={styles.gap}>
            <Text style={styles.h}>1. IDENTITY</Text>
            {usesPassphraseVault ? (
              <TextInput
                style={styles.input}
                value={passphrase}
                onChangeText={setPassphrase}
                placeholder="Passphrase"
                placeholderTextColor={colors.textMute}
                secureTextEntry
              />
            ) : null}
            <Button
              label={usesPassphraseVault ? 'Create or unlock' : 'Load or create wallet'}
              variant="secondary"
              disabled={busy || (usesPassphraseVault && passphrase.length < 4)}
              onPress={openIdentity}
            />
            {walletInfo ? <Text style={styles.dim}>{walletInfo}</Text> : null}
            {wallet ? <Text style={styles.mono}>{wallet.account.did}</Text> : null}
            {expires ? <Text style={styles.dim}>Session expires {new Date(expires).toLocaleString()}</Text> : null}
            {mnemonic ? (
              <Text style={styles.warn}>Recovery phrase (shown once on web): {mnemonic}</Text>
            ) : null}
          </Panel>

          <Panel style={styles.gap}>
            <Text style={styles.h}>2. SERVER</Text>
            <TextInput
              style={styles.input}
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.dim}>
              Android emulator: run `adb reverse tcp:3001 tcp:3001` so localhost reaches your machine.
            </Text>
            <Button label={busy ? 'Running…' : 'Run smoke test'} disabled={busy} onPress={run} />
          </Panel>

          {steps.map((s) => (
            <View key={s.name} style={styles.step}>
              <Text style={[styles.stepName, { color: s.ok ? colors.win : colors.lose }]}>
                {s.ok ? '✔' : '✘'} {s.name}
              </Text>
              <Text style={styles.dim}>
                {s.ms} ms {s.detail ? `· ${s.detail}` : ''}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16 },
  col: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 10 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900' },
  gap: { gap: 8 },
  h: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  dim: { color: colors.textDim, fontSize: 13 },
  warn: { color: colors.gold, fontSize: 13 },
  mono: { color: colors.text, fontSize: 11, fontFamily: monoFont },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 10,
    color: colors.text,
    backgroundColor: colors.bgDeep,
  },
  step: { paddingVertical: 4 },
  stepName: { fontWeight: '800', fontSize: 14 },
});
