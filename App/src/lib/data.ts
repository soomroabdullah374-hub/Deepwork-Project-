/** Answers from the API, kept so a screen can show the last one at once while a fresh one comes in. */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { app, open, problem } from './api';
import { read, write } from './keep';

type Entry = { data: unknown; at: number; error: string; asking: Promise<void> | null };
const shelf = new Map<string, Entry>();
const heard = new Map<string, Set<() => void>>();
/** Kept on the phone too, so the app opens with something to show even without a connection. */
const LASTING = ['/home', '/orders', '/public/site'];

const place = (path: string) => 'data' + path.replace(/\W+/g, '-');

function entry(path: string): Entry {
  let e = shelf.get(path);
  if (!e) {
    e = { data: LASTING.includes(path) ? read(place(path)) ?? undefined : undefined, at: 0, error: '', asking: null };
    shelf.set(path, e);
  }
  return e;
}

function put(path: string, patch: Partial<Entry>) {
  shelf.set(path, { ...entry(path), ...patch });
  heard.get(path)?.forEach((f) => f());
}

export function load(path: string): Promise<void> {
  const e = entry(path);
  if (e.asking) return e.asking;
  const asking = (path.startsWith('/public') ? open<unknown>(path.slice(7)) : app<unknown>('GET', path)).then(
    (data) => { if (shelf.get(path)?.asking !== asking) return; put(path, { data, at: Date.now(), error: '', asking: null }); if (LASTING.includes(path)) write(place(path), data); },
    (err) => { if (shelf.get(path)?.asking === asking) put(path, { error: problem(err), asking: null }); },
  );
  shelf.set(path, { ...e, asking });
  return asking;
}

/** What a screen just learned another way (an answer to a change it made). */
export const learn = (path: string, data: unknown) => put(path, { data, at: Date.now(), error: '' });
export const known = <R>(path: string) => entry(path).data as R | undefined;
/** Ask again the next time a screen that shows it comes up, and now if one is up. */
export function stale(...paths: string[]) {
  shelf.forEach((e, path) => {
    if (!paths.some((p) => path === p || path.startsWith(p + '/') || path.startsWith(p + '?'))) return;
    put(path, { at: 0 });
    if (heard.get(path)?.size) void load(path);
  });
}

export function forgetData() {
  shelf.forEach((_, path) => { if (LASTING.includes(path) && !path.startsWith('/public')) write(place(path), null); });
  [...shelf.keys()].filter((k) => !k.startsWith('/public')).forEach((k) => { shelf.delete(k); heard.get(k)?.forEach((f) => f()); });
}

/** `data` is the last answer; asked again when the screen comes up (if older than `fresh` ms), and every `every` ms while it is up. */
export function useData<R>(path: string | null, { fresh = 5000, every = 0 }: { fresh?: number; every?: number } = {}) {
  const key = path ?? '';
  const e = useSyncExternalStore(
    useCallback((f: () => void) => {
      if (!key) return () => {};
      const set = heard.get(key) ?? new Set(); heard.set(key, set); set.add(f);
      return () => { set.delete(f); };
    }, [key]),
    () => (key ? entry(key) : NONE), () => NONE,
  );
  const up = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!key) return;
    up.current = true;
    const ask = () => { if (Date.now() - entry(key).at > fresh) void load(key); };
    ask();
    const back = AppState.addEventListener('change', (s) => { if (s === 'active' && up.current) ask(); });
    const timer = every ? setInterval(() => { if (AppState.currentState === 'active') void load(key); }, every) : undefined;
    return () => { up.current = false; back.remove(); clearInterval(timer); };
  }, [key, fresh, every]));
  const reload = useCallback(() => (key ? load(key) : Promise.resolve()), [key]);
  return { data: e.data as R | undefined, error: e.error, asking: !!e.asking, reload };
}
const NONE: Entry = { data: undefined, at: 0, error: '', asking: null };

/** Runs `f` every `ms` while the component is there. */
export function useEvery(ms: number, f: () => void) {
  const last = useRef(f);
  useEffect(() => { last.current = f; });
  useEffect(() => { if (!ms) return; const t = setInterval(() => last.current(), ms); return () => clearInterval(t); }, [ms]);
}
