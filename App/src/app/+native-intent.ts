import { keepForLater, screenFor } from '@/lib/links';
import { session } from '@/lib/session';

/** Every link that opens the app passes here first. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    if (/expo-development-client|^exp\+/.test(path)) return path;
    if (/^[a-z][a-z0-9+.-]*:\/\/auth(?:[/?#]|$)/i.test(path)) return initial ? '/' : null; // back from Google: signInWithGoogle takes it
    const to = screenFor(path) ?? '/';
    if (session().token) return String(to);
    if (to !== '/') keepForLater(to); // opened once they are signed in
    return initial ? '/welcome' : null;
  } catch {
    return '/';
  }
}
