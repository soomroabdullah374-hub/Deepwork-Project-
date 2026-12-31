/** Who is signed in, and what the app remembers about them. */
import { useSyncExternalStore } from 'react';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as WebBrowser from 'expo-web-browser';
import { API, ApiError, app, setToken, whenSignedOut } from './api';
import { forgetData } from './data';
import { read, secret, write } from './keep';
import { forgetPush } from './push';
import type { Me, Settings } from './types';

type Session = { token: string | null; me: Me | null };

let now: Session = { token: secret.read('session'), me: read<Me>('me') };
setToken(now.token);
const heard = new Set<() => void>();

function set(next: Partial<Session>) {
  now = { ...now, ...next };
  heard.forEach((f) => f());
}

export const session = () => now;
export function useSession(): Session {
  return useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, session, session);
}
/** The signed-in customer. Screens behind the sign-in can rely on it. */
export const useMe = () => useSession().me ?? NOBODY;

const NOBODY: Me = {
  name: '', email: '', business: '', phone: '', google: false, recordings_kept: 0,
  settings: { lang: 'en', speed: 1, captions: true, recordings: true, updates: true, news: false },
};

function keepMe(me: Me) { write('me', me); set({ me }); }

function enter(out: { token: string; me: Me }) {
  secret.write('session', out.token);
  setToken(out.token);
  write('me', out.me);
  set({ token: out.token, me: out.me });
}

function leave() {
  secret.write('session', null);
  setToken(null);
  write('me', null);
  forgetData();
  set({ token: null, me: null });
}
whenSignedOut(leave);

let changes = 0;
export async function refreshMe() {
  if (!now.token) return;
  const before = changes, me = await app<Me>('GET', '/me');
  if (before === changes && now.token) keepMe(me);            // what was changed in the meantime is newer
}

/** Shows the change at once, and takes it back when the server says no. */
export async function changeMe(patch: { name?: string; business?: string; phone?: string; settings?: Partial<Settings> }) {
  const before = now.me;
  changes += 1;
  if (before) set({ me: { ...before, ...patch, settings: { ...before.settings, ...patch.settings } } });
  try { keepMe(await app<Me>('PATCH', '/me', patch)); } catch (e) { set({ me: before }); throw e; }
}

export async function deleteRecordings() {
  await app('DELETE', '/me/recordings');
  if (now.me) keepMe({ ...now.me, recordings_kept: 0 });
}

const phone = () => Device.modelName ?? Device.deviceName ?? '';

export const sendCode = (email: string) => app<{ ok: true; email: string; minutes: number }>('POST', '/auth/code', { email });

export async function signInWithCode(email: string, code: string, name: string) {
  enter(await app<{ token: string; me: Me }>('POST', '/auth/verify', { email, code, name, device: phone() }));
}

const GOOGLE_BACK = 'deepwork://auth';

/** Google's own page opens in the phone's browser; what comes back only works together with the secret kept here. False: they closed it. */
export async function signInWithGoogle(name: string): Promise<boolean> {
  const verifier = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  const out = await WebBrowser.openAuthSessionAsync(`${API}/api/app/auth/google?challenge=${challenge}&return_to=${encodeURIComponent(GOOGLE_BACK)}`, GOOGLE_BACK);
  if (out.type !== 'success') return false;
  const code = /[?&]code=([^&#]+)/.exec(out.url)?.[1], error = /[?&]error=([^&#]+)/.exec(out.url)?.[1];
  if (error === 'cancelled') return false;
  if (!code) throw new ApiError('Google did not sign you in. Try again, or use your email.', 400);
  enter(await app<{ token: string; me: Me }>('POST', '/auth/google/finish', { code: decodeURIComponent(code), verifier, name, device: phone() }));
  return true;
}

export async function signOut() {
  const push = await forgetPush();
  try { await app('POST', '/auth/signout', { push }); } catch { /* without a connection the phone still forgets the sign-in */ }
  leave();
}

export async function deleteAccount() {
  await app('DELETE', '/me');
  leave();
}
