import { colors } from '@/theme';
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { Button } from './ui';

const backToStack = (id: string) =>
  // Back to the stack screen already in the stack (or open it), never a second copy.
  router.dismissTo({ pathname: '/stack/[id]', params: { id } });

/** The end of a stack's pickup run: pick your card, or try again. */
export function StackRunAction({ stackId, won, onAgain }: { stackId: string; won: boolean; onAgain: () => void }) {
  if (won) {
    return (
      <>
        <Text style={styles.ok}>You won a card from the stack.</Text>
        <Button label="PICK YOUR CARD" sublabel="any card still in the stack" size="lg" onPress={() => backToStack(stackId)} />
      </>
    );
  }
  return (
    <>
      <Text style={styles.body}>Clear both rounds to win a card. Same deal every time, so you can learn it.</Text>
      <Button label="TRY AGAIN" size="lg" onPress={onAgain} />
      <Button label="Back to the stack" variant="secondary" onPress={() => backToStack(stackId)} />
    </>
  );
}

const styles = StyleSheet.create({
  ok: { color: colors.win, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.textDim, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
