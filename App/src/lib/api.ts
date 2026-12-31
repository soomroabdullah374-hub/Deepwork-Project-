/** Requests to the DeepWork API. Its error texts are written for customers, so screens can show them as they are. */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Set with EXPO_PUBLIC_API_URL when the app is built. While developing, the computer that serves the app is asked on port 8000. */
function findApi(): string {
  const set = process.env.EXPO_PUBLIC_API_URL;
  if (set) return set.replace(/\/+$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost')}:8000`;
}

export const API = findApi();
export const SOCKET = API.replace(/^http/, 'ws');

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export const OFFLINE = 'No connection. Check your internet and try again.';

let token: string | null = null;
let onSignedOut = () => {};
export const setToken = (t: string | null) => { token = t; };
export const getToken = () => token;
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

async function ask<R>(method: Method, path: string, body?: unknown): Promise<R> {
  const used = token;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(API + path, {
      method, signal: stop.signal,
      headers: { ...(used ? { Authorization: `Bearer ${used}` } : null), ...(body === undefined ? null : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(OFFLINE, 0);
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => null) as { detail?: unknown } | null;
  if (res.ok) return data as R;
  if (res.status === 401 && used && used === token) onSignedOut();
  const said = typeof data?.detail === 'string' ? data.detail : '';
  throw new ApiError(said || (res.status >= 500 ? 'Something went wrong on our side. Try again in a moment.' : 'That did not work. Try again.'), res.status);
}

/** The signed-in customer's own data. */
export const app = <R = { ok: true }>(method: Method, path: string, body?: unknown) => ask<R>(method, '/api/app' + path, body);
/** What the website shows to everyone. */
export const open = <R>(path: string) => ask<R>('GET', '/api/public' + path);

export const problem = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
