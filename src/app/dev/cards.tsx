/**
 * Development-only gallery of every card variant (dev builds and local web).
 * For checking card treatments; the player-facing catalogue is the Collection.
 */
import { PlayingCardView } from '@/components/playing-card';
import { Button, Panel } from '@/components/ui';
import { cardFromId, DEFAULT_GAME_DATA } from '@/game';
import { colors, rarityColors, titleStyle } from '@/theme';
import { goBack } from '@/utils/navigation';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SAMPLE = ['As', 'Kh', '10c', '7d'];

export default function CardGallery() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Button label="‹ Back" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={goBack} />
          <Text style={styles.title}>Card variants</Text>
          {DEFAULT_GAME_DATA.variants.map((v) => (
            <Panel key={v.id} style={styles.gap}>
              <Text style={[styles.rarity, { color: rarityColors[v.rarity].edge }]}>{rarityColors[v.rarity].label.toUpperCase()}</Text>
              <Text style={styles.name}>{v.name}</Text>
              <Text style={styles.p}>{v.description}</Text>
              <View style={styles.row}>
                {SAMPLE.map((id) => cardFromId(v.ranks ? `${['J', 'Q', 'K'][SAMPLE.indexOf(id) % 3]}${id.slice(-1)}` : id, v.id))
                  .map((card) => (card ? <PlayingCardView key={card.id} card={card} width={56} /> : null))}
              </View>
            </Panel>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  col: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12 },
  title: { color: colors.text, fontSize: 28, ...titleStyle() },
  gap: { gap: 6 },
  rarity: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  name: { color: colors.text, fontSize: 18, ...titleStyle() },
  p: { color: colors.textDim, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
