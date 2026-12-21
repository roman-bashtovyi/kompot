// Thin, safe wrapper over window.Telegram.WebApp.
// Every call checks the client's Bot API version, so older Telegram apps
// (and a normal browser during development) simply skip what they don't support.

// telegram-web-app.js is loaded in index.html, so this exists even in a plain browser.
export const tg = window.Telegram.WebApp;

/** True inside Telegram; false in a plain browser (local dev). */
export const inTelegram = Boolean(tg?.initData);

export const supports = (version: string) => inTelegram && tg.isVersionAtLeast(version);

/** Light or dark, from Telegram (or the system in a plain browser). */
function applyColorScheme() {
  const dark = inTelegram ? tg.colorScheme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
}

export function initTelegram() {
  applyColorScheme();
  if (!inTelegram) return;
  tg.onEvent('themeChanged', applyColorScheme);
  tg.ready();
  tg.expand();
  if (supports('6.1')) {
    tg.setHeaderColor('secondary_bg_color');
    tg.setBackgroundColor('secondary_bg_color');
  }
  if (supports('7.7')) tg.disableVerticalSwipes(); // Scrolling a list shouldn't close the app.
  if (supports('7.10')) tg.setBottomBarColor('secondary_bg_color');
}

export const haptic = {
  tap: () => supports('6.1') && tg.HapticFeedback.selectionChanged(),
  light: () => supports('6.1') && tg.HapticFeedback.impactOccurred('light'),
  success: () => supports('6.1') && tg.HapticFeedback.notificationOccurred('success'),
  error: () => supports('6.1') && tg.HapticFeedback.notificationOccurred('error'),
};

export function showAlert(message: string): Promise<void> {
  if (!supports('6.2')) return Promise.resolve(window.alert(message));
  return new Promise((resolve) => tg.showAlert(message, () => resolve()));
}

export function confirm(message: string): Promise<boolean> {
  if (!supports('6.2')) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => tg.showConfirm(message, resolve));
}

export function openLink(url: string) {
  if (inTelegram) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

/** Opens Telegram's "share" screen with a link and a short text. */
export function shareLink(url: string, text: string) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (supports('6.1')) tg.openTelegramLink(share);
  else window.open(share, '_blank', 'noopener');
}

/** Called when the user comes back to the app, so we can refresh data. */
export function onResume(callback: () => void): () => void {
  const onVisible = () => document.visibilityState === 'visible' && callback();
  document.addEventListener('visibilitychange', onVisible);
  if (supports('8.0')) tg.onEvent('activated', callback);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    if (supports('8.0')) tg.offEvent('activated', callback);
  };
}
