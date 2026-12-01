import { router } from 'expo-router';

/** Back to the previous screen, or home when there is none (a deep link, a web reload). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Card details for one card: "7h", "foil", and which back (Classic when left out). */
export function openCard(card: string, variant: string, back?: string) {
  router.push({ pathname: '/card/[card]', params: { card, variant, ...(back ? { back } : {}) } });
}
