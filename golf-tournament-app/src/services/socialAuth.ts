// Web-only helpers for Sign in with Google (Google Identity Services) and Sign in with Apple JS.
// Both produce an ID token that the backend verifies at /api/auth/social.

export type SocialProvider = 'google' | 'apple';

export type SocialProviders = {
  google: { clientId: string } | null;
  apple: { clientId: string; redirectURI: string | null } | null;
};

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
const APPLE_SCRIPT = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';

const scriptPromises: { [src: string]: Promise<void> } = {};

const loadScript = (src: string): Promise<void> => {
  if (!scriptPromises[src]) {
    scriptPromises[src] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        delete scriptPromises[src];
        reject(new Error(`Failed to load ${src}`));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromises[src];
};

// Google calls a single callback per page, so initialise once and swap the handler
let googleInitialized = false;
let googleTokenHandler: ((idToken: string) => void) | null = null;

export const renderGoogleButton = async (
  containerId: string,
  clientId: string,
  width: number,
  onToken: (idToken: string) => void
) => {
  await loadScript(GOOGLE_SCRIPT);
  const google = (window as any).google;
  googleTokenHandler = onToken;
  if (!googleInitialized) {
    google.accounts.id.initialize({
      client_id: clientId,
      callback: (response: any) => googleTokenHandler?.(response.credential),
    });
    googleInitialized = true;
  }
  const container = document.getElementById(containerId);
  if (container) {
    google.accounts.id.renderButton(container, {
      theme: 'filled_black',
      size: 'large',
      shape: 'rectangular',
      text: 'continue_with',
      width: Math.round(Math.min(400, Math.max(200, width))),
    });
  }
};

let appleReady = false;

// Load and initialise ahead of time: signIn() opens a popup, which browsers
// only allow when it's called straight from the click.
export const prepareApple = async (clientId: string, redirectURI: string | null) => {
  await loadScript(APPLE_SCRIPT);
  (window as any).AppleID.auth.init({
    clientId,
    scope: 'name email',
    redirectURI: redirectURI || window.location.origin,
    usePopup: true,
  });
  appleReady = true;
};

// Resolves to null if the user closes the popup
export const signInWithApple = async (): Promise<{ idToken: string; name?: string } | null> => {
  if (!appleReady) throw new Error('Apple sign-in is still loading. Please try again.');
  try {
    const response = await (window as any).AppleID.auth.signIn();
    const { firstName, lastName } = response.user?.name || {};
    return {
      idToken: response.authorization.id_token,
      name: [firstName, lastName].filter(Boolean).join(' ') || undefined,
    };
  } catch (error: any) {
    if (error?.error === 'popup_closed_by_user' || error?.error === 'user_cancelled_authorize') return null;
    throw new Error('Apple sign-in failed. Please try again.');
  }
};

// "charset=utf-8" rather than "utf8", which react-native-web would encode a second time
export const APPLE_LOGO_URI = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="#ffffff" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>'
);
