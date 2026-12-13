import { router, useNavigation } from 'expo-router';
import { Platform } from 'react-native';

/** Home (the Play tab) is `index`, at /, and on the web `play`, at /play: the hosted site has its landing page at / (deploy/web). */
export const HOME_ROUTE = Platform.OS === 'web' ? 'play' : 'index';
export const HOME = HOME_ROUTE === 'play' ? '/play' : '/';

/** A tab, closing every screen above the tabs (pushing it would pile a second copy of the tabs on the stack). */
export function openTab(href: '/collection' | '/discover' | typeof HOME) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(href);
}

/** Home: the Play tab, closing every screen above it. */
export function goHome() {
  openTab(HOME);
}

/** Back to the previous screen, or home when there is none (a deep link, a web reload). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else goHome();
}

/** Card details for one card: "7h", "foil", and which back (Classic when left out). */
export function openCard(card: string, variant: string, back?: string) {
  router.push({ pathname: '/card/[card]', params: { card, variant, ...(back ? { back } : {}) } });
}

/**
 * Opens one of the screens that link to each other (Drop, Shared, Objectives),
 * or goes back to it when it's already open under this one, so following
 * their links in a circle doesn't pile them up.
 */
export function useOpenOnce() {
  const navigation = useNavigation();
  return (href: '/drop' | '/shared' | '/objectives') => {
    if (navigation.getState()?.routes.some((r) => r.name === href.slice(1))) router.dismissTo(href);
    else router.push(href);
  };
}
