import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Running as an app on the web: opening with no signal (public/sw.js) and "Add to Home Screen"

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

export const startOfflineSupport = () => {
  if (!isWeb || __DEV__ || !('serviceWorker' in navigator)) return;
  const start = async () => {
    try {
      await navigator.serviceWorker.register('/sw.js');
      const { active } = await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType('resource').map(entry => entry.name).filter(url => url.startsWith(window.location.origin));
      active?.postMessage({ type: 'store-files', urls });
    } catch (error) {
      console.warn('Offline support is unavailable:', error);
    }
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
};

// Android offers its own install prompt, which has to be caught when the page loads and shown later
let installPrompt: any = null;
const promptListeners = new Set<() => void>();
if (isWeb && typeof window.addEventListener === 'function') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    promptListeners.forEach(listener => listener());
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    promptListeners.forEach(listener => listener());
  });
}

const isInstalled = () => isWeb && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);
const isIOS = () => isWeb && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

// How this device can add Caddie to its home screen: 'prompt' (one tap), 'ios' (by hand from the share
// menu), or null when it's already installed or the browser doesn't offer it
export const useInstall = () => {
  const [, update] = useState(0);
  useEffect(() => {
    const listener = () => update(n => n + 1);
    promptListeners.add(listener);
    return () => { promptListeners.delete(listener); };
  }, []);
  const method: 'prompt' | 'ios' | null = isInstalled() ? null : installPrompt ? 'prompt' : isIOS() ? 'ios' : null;
  const install = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    update(n => n + 1);
  };
  return { method, install };
};
