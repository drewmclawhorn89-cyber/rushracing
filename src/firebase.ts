import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export type CarCustomization = {
  color: string;
  wheels: string;
  spoiler: string;
};

export type RacingCloudSave = {
  coins: number;
  xp: number;
  wins: number;
  unlockedCars: string[];
  custom: Record<string, CarCustomization>;
  selectedCar: string;
  selectedTrack: 'city' | 'desert' | 'mountain' | 'coast';
  onlineName: string;
};

export type GlobalTrackRecord = {
  userId: string;
  trackId: 'city' | 'desert' | 'mountain' | 'coast';
  driverName: string;
  carName: string;
  mode: 'Race' | 'Time Trial' | 'Online';
  time: number;
};

const VALID_TRACKS = new Set(['city', 'desert', 'mountain', 'coast']);
const VALID_MODES = new Set(['Race', 'Time Trial', 'Online']);

export async function signInWithEmail(email: string, password: string): Promise<User> {
  try {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
  } catch (error) {
    throw humanizeAuthError(error, 'Email');
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<User> {
  try {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    return result.user;
  } catch (error) {
    throw humanizeAuthError(error, 'Email');
  }
}

// ---------------------------------------------------------------------------
// OAUTH SIGN-IN (GOOGLE + MICROSOFT)
// ---------------------------------------------------------------------------

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.setCustomParameters({
  // 'common' lets both personal Microsoft accounts and work/school accounts in.
  tenant: 'common',
  prompt: 'select_account'
});
microsoftProvider.addScope('openid');
microsoftProvider.addScope('profile');
microsoftProvider.addScope('email');
microsoftProvider.addScope('User.Read');

/** Thrown when the identity provider has not been set up in Firebase yet. */
export class ProviderNotConfiguredError extends Error {
  readonly providerLabel: string;
  readonly needsProviderSetup = true;

  constructor(providerLabel: string) {
    super(
      `${providerLabel} sign-in isn't switched on for this app yet. ` +
        `An administrator needs to enable the ${providerLabel} provider in Firebase Console → Authentication → Sign-in method.`
    );
    this.name = 'ProviderNotConfiguredError';
    this.providerLabel = providerLabel;
  }
}

/** True when the game is running inside an embedded preview frame. */
function isEmbeddedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Detects Firebase's "provider isn't configured" failure across SDK versions. */
function isProviderMissing(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const message = String((error as { message?: string })?.message || '');
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return true;
  }
  return /identity provider configuration is not found|provider is not enabled/i.test(message);
}

/**
 * Shared popup-then-redirect OAuth flow.
 * Uses a popup where possible and falls back to a full-page redirect when
 * popups are unavailable (embedded frames, strict popup blockers).
 * Resolves with `null` when the flow continues as a redirect, or when the
 * player simply closed the popup without picking an account.
 */
async function runOAuthSignIn(
  provider: OAuthProvider | GoogleAuthProvider,
  providerLabel: string
): Promise<User | null> {
  // Popups are blocked inside embedded preview frames, so go straight to the
  // redirect flow there instead of flashing an error first.
  if (isEmbeddedFrame()) {
    try {
      await signInWithRedirect(auth, provider);
      return null;
    } catch (error) {
      if (isProviderMissing(error)) throw new ProviderNotConfiguredError(providerLabel);
      throw humanizeAuthError(error, providerLabel);
    }
  }

  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return null;
    }
    if (isProviderMissing(error)) {
      throw new ProviderNotConfiguredError(providerLabel);
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      try {
        await signInWithRedirect(auth, provider);
        return null;
      } catch (redirectError) {
        if (isProviderMissing(redirectError)) throw new ProviderNotConfiguredError(providerLabel);
        throw humanizeAuthError(redirectError, providerLabel);
      }
    }
    throw humanizeAuthError(error, providerLabel);
  }
}

/** Opens the Google account chooser and signs the player in. */
export async function signInWithGoogle(): Promise<User | null> {
  return runOAuthSignIn(googleProvider, 'Google');
}

/** Opens the Microsoft account chooser and signs the player in. */
export async function signInWithMicrosoft(): Promise<User | null> {
  return runOAuthSignIn(microsoftProvider, 'Microsoft');
}

/**
 * Completes an OAuth sign-in that was handed off to a full-page redirect.
 * Covers every provider. Safe to call on every page load; resolves to null
 * when there is nothing to finish.
 */
export async function completeGoogleRedirect(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (error) {
    if (isProviderMissing(error)) return null;
    throw humanizeAuthError(error, 'Account');
  }
}

function humanizeAuthError(error: unknown, providerLabel = 'Google'): Error {
  const code = (error as { code?: string })?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('Incorrect email or password. Try again, or create a new account.');
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('An account with this email already exists. Sign in instead.');
  }
  if (code === 'auth/weak-password') {
    return new Error('That password is too weak. Use at least 6 characters.');
  }
  if (code === 'auth/invalid-email') {
    return new Error('That email address does not look right.');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('Too many attempts. Wait a moment and try again.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Could not reach the sign-in service. Check your connection and try again.');
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return new Error(
      `${providerLabel} sign-in isn't authorized for ${host} yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      `${providerLabel} sign-in is not enabled for this project yet. Enable the ${providerLabel} provider in Firebase Console → Authentication → Sign-in method.`
    );
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return new Error(
      'An account already exists with this email using a different sign-in method. Sign in with that method instead.'
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error(`${providerLabel} sign-in was cancelled.`);
  }
  if (code === 'auth/internal-error') {
    return new Error(`${providerLabel} sign-in could not complete. Check that this domain is authorized in Firebase and try again.`);
  }
  const message = (error as { message?: string })?.message || '';
  return new Error(message || 'Sign-in failed. Please try again.');
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

function sanitizeRacingSave(raw: Partial<RacingCloudSave>, fallbackName: string): RacingCloudSave {
  const unlockedCars = Array.isArray(raw.unlockedCars) && raw.unlockedCars.length > 0
    ? raw.unlockedCars.slice(0, 12).map((s) => String(s).slice(0, 24)).filter(Boolean)
    : ['bmw'];

  const custom: Record<string, CarCustomization> = {};
  if (raw.custom && typeof raw.custom === 'object') {
    Object.entries(raw.custom).slice(0, 12).forEach(([carId, cfg]) => {
      if (!cfg || typeof cfg !== 'object') return;
      custom[String(carId).slice(0, 24)] = {
        color: String(cfg.color || '#2563eb').slice(0, 16),
        wheels: String(cfg.wheels || '5spoke').slice(0, 24),
        spoiler: String(cfg.spoiler || 'street').slice(0, 24)
      };
    });
  }

  const rawTrack = String(raw.selectedTrack || 'city');
  const selectedTrack = (VALID_TRACKS.has(rawTrack) ? rawTrack : 'city') as RacingCloudSave['selectedTrack'];

  return {
    coins: Math.max(0, Math.min(100000000, Math.round(Number(raw.coins) || 0))),
    xp: Math.max(0, Math.min(100000000, Math.round(Number(raw.xp) || 0))),
    wins: Math.max(0, Math.min(1000000, Math.round(Number(raw.wins) || 0))),
    unlockedCars: unlockedCars.length > 0 ? unlockedCars : ['bmw'],
    custom,
    selectedCar: String(raw.selectedCar || 'bmw').slice(0, 24) || 'bmw',
    selectedTrack,
    onlineName: String(raw.onlineName || fallbackName).trim().slice(0, 16) || 'Driver'
  };
}

export async function loadUserCloudSave(uid: string): Promise<RacingCloudSave | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<RacingCloudSave>;
    return sanitizeRacingSave(data, data.onlineName || 'Driver');
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserCloudSave(user: User, save: Partial<RacingCloudSave>): Promise<void> {
  if (!user) return;
  const clean = sanitizeRacingSave(save, user.displayName || 'Driver');
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let existingCreatedAt: Timestamp | null = null;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      existingCreatedAt = (snap.data() as { createdAt?: Timestamp }).createdAt || null;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const displayName = (user.displayName || clean.onlineName || 'Driver').trim().slice(0, 60) || 'Driver';

  try {
    await setDoc(ref, {
      ownerId: user.uid,
      displayName,
      email: (user.email || '').slice(0, 120),
      photoURL: (user.photoURL || '').slice(0, 400),
      ...clean,
      createdAt: existingCreatedAt ?? serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitGlobalTrackRecord(
  user: User,
  payload: {
    trackId: string;
    carName: string;
    mode: string;
    time: number;
    driverName: string;
  }
): Promise<void> {
  if (!user) return;
  const trackId = VALID_TRACKS.has(payload.trackId) ? payload.trackId : 'city';
  const mode = VALID_MODES.has(payload.mode) ? payload.mode : 'Race';
  const lapTime = Number(payload.time);
  if (!Number.isFinite(lapTime) || lapTime <= 0 || lapTime > 36000) return;

  const recordId = `${trackId}_${user.uid}`;
  const path = `trackRecords/${recordId}`;
  const ref = doc(db, 'trackRecords', recordId);

  let existingCreatedAt: Timestamp | null = null;
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as { time?: number; createdAt?: Timestamp };
      existingCreatedAt = existingData.createdAt || null;
      if (typeof existingData.time === 'number' && existingData.time <= lapTime) {
        return;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    await setDoc(ref, {
      userId: user.uid,
      trackId,
      driverName: String(payload.driverName || user.displayName || 'Driver').trim().slice(0, 16) || 'Driver',
      carName: String(payload.carName || 'GT Machine').trim().slice(0, 40) || 'GT Machine',
      mode,
      time: Math.round(lapTime * 1000) / 1000,
      createdAt: existingCreatedAt ?? serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchGlobalTrackRecords(trackId: string): Promise<GlobalTrackRecord[]> {
  if (!auth.currentUser) return [];
  const safeTrack = normalizeTrackId(trackId);
  const path = 'trackRecords';
  try {
    const q = query(
      collection(db, 'trackRecords'),
      where('trackId', '==', safeTrack),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GlobalTrackRecord)
      .filter((r) => r && typeof r.time === 'number' && r.time > 0)
      .sort((a, b) => a.time - b.time)
      .slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// FRIENDS, CREW DISCOVERY & RACE INVITES
// ============================================================================

export type DriverPresenceStatus = 'online' | 'lobby' | 'racing' | 'offline';
export type ValidTrackId = 'city' | 'desert' | 'mountain' | 'coast';

export type PublicDriverProfile = {
  ownerId: string;
  driverName: string;
  friendCode: string;
  photoURL: string;
  selectedCar: string;
  activeRoomCode: string;
  activeTrack: ValidTrackId;
  status: DriverPresenceStatus;
};

export type FriendRequestDoc = {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  fromPhoto: string;
  toPhoto: string;
  status: 'pending' | 'accepted';
};

export type FriendEntry = {
  pairId: string;
  uid: string;
  name: string;
  photoURL: string;
  friendCode: string;
  selectedCar: string;
  activeRoomCode: string;
  activeTrack: ValidTrackId;
  status: DriverPresenceStatus;
};

export type RaceInviteDoc = {
  id: string;
  fromUid: string;
  toUid: string;
  friendPairId: string;
  fromName: string;
  roomCode: string;
  trackId: ValidTrackId;
};

export function normalizeTrackId(raw: string): ValidTrackId {
  if (raw === 'coastal' || raw === 'coast') return 'coast';
  if (VALID_TRACKS.has(raw)) return raw as ValidTrackId;
  return 'city';
}

export function getFriendPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export function getMyFriendCode(uid: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h1 = 2166136261;
  let h2 = 374761393;
  for (let i = 0; i < uid.length; i++) {
    const c = uid.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 17), 2246822519) >>> 0;
  }
  let code = '';
  let bits = h1;
  for (let i = 0; i < 6; i++) {
    if (i === 3) bits = h2;
    code += alphabet[bits % alphabet.length];
    bits = (bits >>> 5) ^ (bits * 31);
    bits = bits >>> 0;
  }
  return code;
}

function cleanDriverName(raw: string | null | undefined): string {
  return String(raw || 'Driver').replace(/[<>]/g, '').trim().slice(0, 16) || 'Driver';
}

function cleanPhotoUrl(raw: string | null | undefined): string {
  return String(raw || '').slice(0, 400);
}

function cleanRoomCode(raw: string | null | undefined): string {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return c.length >= 4 ? c : '';
}

export async function upsertPublicDriver(
  user: User,
  payload: {
    driverName: string;
    selectedCar: string;
    activeRoomCode?: string;
    activeTrack?: string;
    status?: DriverPresenceStatus;
  }
): Promise<PublicDriverProfile | null> {
  if (!user.emailVerified) return null;
  const path = `publicDrivers/${user.uid}`;
  const ref = doc(db, 'publicDrivers', user.uid);
  const driverName = cleanDriverName(payload.driverName || user.displayName);
  const photoURL = cleanPhotoUrl(user.photoURL);
  const selectedCar = String(payload.selectedCar || 'bmw').slice(0, 24) || 'bmw';
  const activeRoomCode = cleanRoomCode(payload.activeRoomCode);
  const activeTrack = normalizeTrackId(payload.activeTrack || 'city');
  const status: DriverPresenceStatus = payload.status || (activeRoomCode ? 'lobby' : 'online');
  const defaultCode = getMyFriendCode(user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as Partial<PublicDriverProfile>;
      await updateDoc(ref, {
        driverName,
        photoURL,
        selectedCar,
        activeRoomCode,
        activeTrack,
        status,
        updatedAt: serverTimestamp()
      });
      return {
        ownerId: user.uid,
        driverName,
        friendCode: existing.friendCode || defaultCode,
        photoURL,
        selectedCar,
        activeRoomCode,
        activeTrack,
        status
      };
    }

    await setDoc(ref, {
      ownerId: user.uid,
      driverName,
      friendCode: defaultCode,
      photoURL,
      selectedCar,
      activeRoomCode,
      activeTrack,
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return {
      ownerId: user.uid,
      driverName,
      friendCode: defaultCode,
      photoURL,
      selectedCar,
      activeRoomCode,
      activeTrack,
      status
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function findDriverByFriendCode(code: string): Promise<PublicDriverProfile | null> {
  if (!auth.currentUser?.emailVerified) return null;
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (clean.length !== 6) return null;
  const path = 'publicDrivers';
  try {
    const q = query(
      collection(db, 'publicDrivers'),
      where('friendCode', '==', clean),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as PublicDriverProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function findPublicDriverByUid(uid: string): Promise<PublicDriverProfile | null> {
  if (!auth.currentUser?.emailVerified || !uid) return null;
  const path = `publicDrivers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'publicDrivers', uid));
    return snap.exists() ? (snap.data() as PublicDriverProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function searchPublicDrivers(term: string, excludeUid: string): Promise<PublicDriverProfile[]> {
  if (!auth.currentUser?.emailVerified) return [];
  const raw = term.trim();
  const upperCode = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const results = new Map<string, PublicDriverProfile>();

  if (upperCode.length === 6) {
    const exact = await findDriverByFriendCode(upperCode);
    if (exact && exact.ownerId !== excludeUid) {
      results.set(exact.ownerId, exact);
    }
  }

  const path = 'publicDrivers';
  try {
    const q = query(collection(db, 'publicDrivers'), limit(50));
    const snap = await getDocs(q);
    const needle = raw.toLowerCase();
    snap.docs.forEach((d) => {
      const data = d.data() as PublicDriverProfile;
      if (!data || !data.ownerId || data.ownerId === excludeUid) return;
      const dName = (data.driverName || '').toLowerCase();
      const fCode = (data.friendCode || '').toLowerCase();
      if (!needle || dName.includes(needle) || fCode.includes(needle)) {
        results.set(data.ownerId, data);
      }
    });
    return Array.from(results.values()).slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(
  user: User,
  myName: string,
  target: { uid: string; driverName: string; photoURL?: string }
): Promise<'sent' | 'accepted' | 'already_friends' | 'already_sent'> {
  if (!user.emailVerified) {
    throw new Error('Sign in with a verified Google account to add friends.');
  }
  if (!target.uid || target.uid === user.uid) {
    throw new Error('Cannot add yourself as a friend.');
  }
  const pairId = getFriendPairId(user.uid, target.uid);
  const path = `friendRequests/${pairId}`;
  const ref = doc(db, 'friendRequests', pairId);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data() as Omit<FriendRequestDoc, 'id'>;
    if (data.status === 'accepted') return 'already_friends';
    if (data.fromUid === user.uid) return 'already_sent';
    if (data.toUid === user.uid) {
      await acceptFriendRequest(user, myName, pairId);
      return 'accepted';
    }
  }

  const targetDriver = await findPublicDriverByUid(target.uid);
  if (!targetDriver) {
    throw new Error('That driver has not synced an online profile yet.');
  }

  try {
    await setDoc(ref, {
      fromUid: user.uid,
      toUid: target.uid,
      fromName: cleanDriverName(myName || user.displayName),
      toName: cleanDriverName(targetDriver.driverName || target.driverName),
      fromPhoto: cleanPhotoUrl(user.photoURL),
      toPhoto: cleanPhotoUrl(targetDriver.photoURL || target.photoURL),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return 'sent';
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(user: User, myName: string, pairId: string): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Sign in with a verified Google account to accept friend requests.');
  }
  const path = `friendRequests/${pairId}`;
  try {
    await updateDoc(doc(db, 'friendRequests', pairId), {
      status: 'accepted',
      toName: cleanDriverName(myName || user.displayName),
      toPhoto: cleanPhotoUrl(user.photoURL),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFriendOrRequest(pairId: string): Promise<void> {
  if (!auth.currentUser?.emailVerified) {
    throw new Error('Sign in with a verified Google account to manage friends.');
  }
  const path = `friendRequests/${pairId}`;
  try {
    await deleteDoc(doc(db, 'friendRequests', pairId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function sendRaceInvite(
  user: User,
  myName: string,
  toUid: string,
  roomCode: string,
  trackId: string
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Sign in with a verified Google account to send race invites.');
  }
  const cleanCode = cleanRoomCode(roomCode);
  if (!cleanCode) throw new Error('Join or host an online room before sending an invite.');
  const inviteId = `${user.uid}_${toUid}`;
  const pairId = getFriendPairId(user.uid, toUid);
  const path = `raceInvites/${inviteId}`;
  const ref = doc(db, 'raceInvites', inviteId);
  const cleanFrom = cleanDriverName(myName || user.displayName);
  const safeTrack = normalizeTrackId(trackId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        fromName: cleanFrom,
        roomCode: cleanCode,
        trackId: safeTrack,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        fromUid: user.uid,
        toUid,
        friendPairId: pairId,
        fromName: cleanFrom,
        roomCode: cleanCode,
        trackId: safeTrack,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function dismissRaceInvite(inviteId: string): Promise<void> {
  if (!auth.currentUser?.emailVerified) return;
  const path = `raceInvites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'raceInvites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSocialState(uid: string): Promise<{
  friends: FriendEntry[];
  incomingRequests: FriendRequestDoc[];
  outgoingRequests: FriendRequestDoc[];
  invites: RaceInviteDoc[];
}> {
  if (!auth.currentUser?.emailVerified || !uid) {
    return { friends: [], incomingRequests: [], outgoingRequests: [], invites: [] };
  }

  try {
    const [toSnap, fromSnap, inviteSnap] = await Promise.all([
      getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(40))),
      getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(40))),
      getDocs(query(collection(db, 'raceInvites'), where('toUid', '==', uid), limit(20)))
    ]);

    const pairMap = new Map<string, FriendRequestDoc>();
    toSnap.docs.forEach((d) => {
      pairMap.set(d.id, { id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) });
    });
    fromSnap.docs.forEach((d) => {
      pairMap.set(d.id, { id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) });
    });

    const incomingRequests: FriendRequestDoc[] = [];
    const outgoingRequests: FriendRequestDoc[] = [];
    const acceptedPairs: FriendRequestDoc[] = [];

    pairMap.forEach((req) => {
      if (req.status === 'accepted') {
        acceptedPairs.push(req);
      } else if (req.toUid === uid) {
        incomingRequests.push(req);
      } else if (req.fromUid === uid) {
        outgoingRequests.push(req);
      }
    });

    const friendDriverSnaps = await Promise.all(
      acceptedPairs.slice(0, 40).map(async (req) => {
        const friendUid = req.fromUid === uid ? req.toUid : req.fromUid;
        const fallbackName = req.fromUid === uid ? req.toName : req.fromName;
        const fallbackPhoto = req.fromUid === uid ? req.toPhoto : req.fromPhoto;
        try {
          const dSnap = await getDoc(doc(db, 'publicDrivers', friendUid));
          const driver = dSnap.exists() ? (dSnap.data() as PublicDriverProfile) : null;
          return {
            pairId: req.id,
            uid: friendUid,
            name: driver?.driverName || fallbackName || 'Driver',
            photoURL: driver?.photoURL || fallbackPhoto || '',
            friendCode: driver?.friendCode || getMyFriendCode(friendUid),
            selectedCar: driver?.selectedCar || 'bmw',
            activeRoomCode: driver?.activeRoomCode || '',
            activeTrack: driver?.activeTrack || 'city',
            status: driver?.status || 'offline'
          } satisfies FriendEntry;
        } catch {
          return {
            pairId: req.id,
            uid: friendUid,
            name: fallbackName || 'Driver',
            photoURL: fallbackPhoto || '',
            friendCode: getMyFriendCode(friendUid),
            selectedCar: 'bmw',
            activeRoomCode: '',
            activeTrack: 'city',
            status: 'offline'
          } satisfies FriendEntry;
        }
      })
    );

    const statusOrder: Record<DriverPresenceStatus, number> = {
      lobby: 0,
      racing: 1,
      online: 2,
      offline: 3
    };
    friendDriverSnaps.sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.name.localeCompare(b.name));

    const invites: RaceInviteDoc[] = inviteSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RaceInviteDoc, 'id'>)
    }));

    return {
      friends: friendDriverSnaps,
      incomingRequests,
      outgoingRequests,
      invites
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'friendRequests');
  }
}

export function subscribeIncomingSocial(uid: string, onChange: () => void): () => void {
  if (!auth.currentUser?.emailVerified || !uid) return () => {};
  const unsubReq = onSnapshot(
    query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(20)),
    () => onChange(),
    (error) => {
      if (auth.currentUser?.uid === uid) {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests');
      }
    }
  );
  const unsubInv = onSnapshot(
    query(collection(db, 'raceInvites'), where('toUid', '==', uid), limit(15)),
    () => onChange(),
    (error) => {
      if (auth.currentUser?.uid === uid) {
        handleFirestoreError(error, OperationType.LIST, 'raceInvites');
      }
    }
  );
  return () => {
    unsubReq();
    unsubInv();
  };
}

