import { router } from 'expo-router';
import { Platform } from 'react-native';

/** Home's path. On the web it's /play: the hosted site has its landing page at / (deploy/web). */
export const HOME = Platform.OS === 'web' ? '/play' : '/';

/** Back to the previous screen, or home when there is none (a deep link, a web reload). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace(HOME);
}

/** Card details for one card: "7h", "foil", and which back (Classic when left out). */
export function openCard(card: string, variant: string, back?: string) {
  router.push({ pathname: '/card/[card]', params: { card, variant, ...(back ? { back } : {}) } });
}
