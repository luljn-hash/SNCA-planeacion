import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);

// Persist the Firebase user session across page reloads.
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted private browsing modes.
});

let isSigningIn = false;
// Access token is cached strictly in memory (never stored in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

function buildProvider(forceConsent: boolean, emailHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  };
  if (emailHint) {
    params.login_hint = emailHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export const initAuth = (
  onUserPresent?: (user: User, token: string | null) => void,
  onSignedOut?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      // Keep the user signed into the app across reloads even when the in-memory
      // Sheets OAuth access token needs to be refreshed on demand.
      onUserPresent?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onSignedOut?.();
    }
  });
};

export const googleSignIn = async (
  forceConsent = false
): Promise<{ user: User; accessToken: string }> => {
  isSigningIn = true;
  try {
    const provider = buildProvider(forceConsent, auth.currentUser?.email);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se recibió un token de acceso de Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};
