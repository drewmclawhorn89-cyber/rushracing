// ============================================================================
// LOCAL DEVICE SIGN-IN
// ----------------------------------------------------------------------------
// A sign-in that always works: no network, no Firebase, no console setup.
//
// The game's cloud features (Google sign-in, friends, global lap records) all
// depend on Firebase Authentication being configured for the hosting domain.
// When that isn't available, players were left unable to sign in at all.
//
// This module gives every player a persistent on-device driver identity with
// the same shape the rest of the app expects from a Firebase user, so the UI,
// local save data, driver name and friend code all work immediately.
// ============================================================================

const SESSION_KEY = 'apexrush.localSession.v1';
const DEVICE_KEY = 'apexrush.deviceId.v1';

/** A signed-in driver stored on this device. Mirrors the Firebase User fields
 *  the game reads, plus an `isLocal` flag used to skip cloud-only calls. */
export type LocalUser = {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  emailVerified: boolean;
  isLocal: true;
};

type Listener = (user: LocalUser | null) => void;

const listeners = new Set<Listener>();

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode, quota). The session simply
    // won't survive a reload, but the current page keeps working.
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

/** A stable per-device id, so a player's friend code stays the same across
 *  reloads and name changes. */
function getDeviceId(): string {
  const existing = safeGet(DEVICE_KEY);
  if (existing && /^[a-z0-9]{10,40}$/.test(existing)) return existing;

  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(20);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let id = '';
  for (let i = 0; i < bytes.length; i++) id += alphabet[bytes[i] % alphabet.length];
  safeSet(DEVICE_KEY, id);
  return id;
}

/** Trim a driver name to something safe and displayable. */
export function cleanLocalName(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned;
}

function buildUser(name: string): LocalUser {
  return {
    uid: `local_${getDeviceId()}`,
    displayName: cleanLocalName(name) || 'Driver',
    email: '',
    photoURL: '',
    emailVerified: true,
    isLocal: true
  };
}

function parseSession(raw: string | null): LocalUser | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<LocalUser>;
    if (!data || typeof data.uid !== 'string' || !data.uid.startsWith('local_')) return null;
    const name = cleanLocalName(data.displayName);
    if (!name) return null;
    return {
      uid: data.uid.slice(0, 64),
      displayName: name,
      email: '',
      photoURL: '',
      emailVerified: true,
      isLocal: true
    };
  } catch {
    return null;
  }
}

/** Restore the saved on-device session, if there is one. */
export function loadLocalSession(): LocalUser | null {
  return parseSession(safeGet(SESSION_KEY));
}

function notify(user: LocalUser | null): void {
  listeners.forEach((listener) => {
    try {
      listener(user);
    } catch (error) {
      console.warn('Local auth listener failed:', error);
    }
  });
}

/**
 * Sign in on this device. Creates (or renames) the local driver profile and
 * persists it. Always succeeds — there is nothing to authenticate against.
 */
export function signInLocal(name: string): LocalUser {
  const user = buildUser(name);
  safeSet(SESSION_KEY, JSON.stringify(user));
  notify(user);
  return user;
}

/** Rename the signed-in local driver without changing the friend code. */
export function updateLocalName(name: string): LocalUser | null {
  const current = loadLocalSession();
  if (!current) return null;
  const renamed: LocalUser = { ...current, displayName: cleanLocalName(name) || current.displayName };
  safeSet(SESSION_KEY, JSON.stringify(renamed));
  notify(renamed);
  return renamed;
}

/** Sign out of the on-device profile. */
export function signOutLocal(): void {
  safeRemove(SESSION_KEY);
  notify(null);
}

/** Subscribe to local session changes. Fires immediately with current state. */
export function subscribeLocalAuth(callback: Listener): () => void {
  listeners.add(callback);
  callback(loadLocalSession());
  return () => {
    listeners.delete(callback);
  };
}
