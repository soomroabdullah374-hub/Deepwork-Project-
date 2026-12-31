/** Small things kept on the phone between visits: the sign-in in the phone's secure store, the rest as plain files. */
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';

export const secret = {
  read: (key: string): string | null => { try { return SecureStore.getItem(key); } catch { return null; } },
  write: (key: string, value: string | null) => {
    if (value === null) void SecureStore.deleteItemAsync(key).catch(() => {});
    else SecureStore.setItem(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  },
};

const file = (key: string) => new File(Paths.document, `deepwork-${key}.json`);

export function read<V>(key: string): V | null {
  try { const f = file(key); return f.exists ? (JSON.parse(f.textSync()) as V) : null; } catch { return null; }
}

export function write(key: string, value: unknown) {
  try {
    const f = file(key);
    if (value === null || value === undefined) { if (f.exists) f.delete(); return; }
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify(value));
  } catch { /* a full phone only loses the copy kept for next time */ }
}
