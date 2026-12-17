/**
 * Development-only native capability check. Proves every native module the
 * next phases rely on is linked and working in this binary (they can't be
 * added later by an OTA update): map, location, camera/QR, notifications,
 * audio, clipboard, gradient + SVG effects.
 */
import { Button, Panel } from '@/components/ui';
import { WorldMap } from '@/components/world-map';
import { colors } from '@/theme';
import { goBack } from '@/utils/navigation';
import { useFormatDistance } from '@/hooks/use-units';
import { distanceMeters, GREAT_SHUFFLE } from '@/world';
import { useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { getPosition } from '@/location/position';
import * as Notifications from 'expo-notifications';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

const home = GREAT_SHUFFLE.home;
const link = `stacked://challenge/${GREAT_SHUFFLE.id}`;

function Row({ name, result }: { name: string; result: string }) {
  const ok = result.startsWith('✔');
  return (
    <Text style={[styles.row, { color: result ? (ok ? colors.win : colors.lose) : colors.textMute }]}>
      {name}: {result || '…'}
    </Text>
  );
}

export default function NativeCheck() {
  const [results, setResults] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setResults((r) => ({ ...r, [k]: v }));
  const [scanning, setScanning] = useState(false);
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const chip = useAudioPlayer(require('@/../assets/sounds/chip.wav'));
  const formatDistance = useFormatDistance();

  const checkLocation = async () => {
    try {
      const r = await getPosition();
      if (!r.ok) return set('location', `✘ ${r.reason}: ${r.message} (the map still works)`);
      const { lat, lng, source, accuracy } = r.position;
      const d = distanceMeters({ lat, lng }, home);
      set('location', `✔ ${lat.toFixed(4)}, ${lng.toFixed(4)} (${source}, ±${Math.round(accuracy ?? 0)} m) · ${formatDistance(d)} from ${home.name}`);
    } catch (err) {
      set('location', `✘ ${String(err)}`);
    }
  };

  const checkCamera = async () => {
    const p = cameraPermission?.granted ? cameraPermission : await requestCamera();
    if (!p.granted) return set('camera', '✘ permission denied');
    setScanning(true);
    set('camera', 'Point at a QR code…');
  };

  const checkNotifications = async () => {
    try {
      if (Platform.OS === 'web') return set('notifications', '✘ not on web (native only)');
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') return set('notifications', `✘ permission ${status}`);
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
      });
      await Notifications.scheduleNotificationAsync({
        content: { title: 'The Great Shuffle', body: 'Goal reached. Claim your Foil 7♥.' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3 },
      });
      set('notifications', '✔ scheduled, arriving in 3 s');
    } catch (err) {
      set('notifications', `✘ ${String(err)}`);
    }
  };

  const checkAudio = () => {
    try {
      chip.seekTo(0);
      chip.play();
      set('audio', '✔ played chip.wav');
    } catch (err) {
      set('audio', `✘ ${String(err)}`);
    }
  };

  const checkClipboard = async () => {
    try {
      await Clipboard.setStringAsync(link);
      const back = await Clipboard.getStringAsync();
      set('clipboard', back === link ? '✔ copied and read back' : `✘ read back "${back}"`);
    } catch (err) {
      set('clipboard', `✘ ${String(err)}`);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Button label="‹ Back" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={goBack} />
          <Text style={styles.title}>Native check</Text>
          <Text style={styles.dim}>Platform: {Platform.OS}. Everything here must work before a store build.</Text>

          <Panel style={styles.gap}>
            <Text style={styles.h}>MAP (MAPLIBRE · OPENFREEMAP)</Text>
            <WorldMap center={home} zoom={13} pins={[{ id: 'gs', lat: home.lat, lng: home.lng, label: '♥ Great Shuffle' }]} />
          </Panel>

          <Panel style={styles.gap}>
            <Text style={styles.h}>EFFECTS (GRADIENT + SVG)</Text>
            <View style={styles.effects}>
              <LinearGradient colors={['#5FE3FF', '#B08CFF', '#FF4DD8', '#5FE3FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.foil}>
                <Text style={styles.foilText}>7♥</Text>
              </LinearGradient>
              <Svg width={64} height={64} viewBox="0 0 24 24">
                <Path d="M12 2l2.9 6.6L22 9.3l-5.4 4.8L18.2 22 12 18.3 5.8 22l1.6-7.9L2 9.3l7.1-.7z" fill={colors.gold} />
              </Svg>
            </View>
          </Panel>

          <Panel style={styles.gap}>
            <Text style={styles.h}>CHECKS</Text>
            <Button label="Location" variant="secondary" onPress={checkLocation} />
            <Button label="Camera / QR" variant="secondary" onPress={checkCamera} />
            {scanning ? (
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  setScanning(false);
                  set('camera', `✔ scanned "${data.slice(0, 60)}"`);
                }}
                onCameraReady={() => set('camera', '✔ camera running, point at a QR code')}
              />
            ) : null}
            <Button label="Notification" variant="secondary" onPress={checkNotifications} />
            <Button label="Sound" variant="secondary" onPress={checkAudio} />
            <Button label="Clipboard" variant="secondary" onPress={checkClipboard} />
          </Panel>

          <Panel style={styles.gap}>
            {['location', 'camera', 'notifications', 'audio', 'clipboard'].map((k) => (
              <Row key={k} name={k} result={results[k] ?? ''} />
            ))}
          </Panel>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  col: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900' },
  dim: { color: colors.textDim, fontSize: 13 },
  h: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  gap: { gap: 8 },
  row: { fontSize: 13, fontWeight: '700' },
  effects: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  foil: { width: 56, height: 78, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  foilText: { color: '#fff', fontSize: 22, fontWeight: '900' },
  camera: { height: 220, borderRadius: 12, overflow: 'hidden' },
});
