/** The same for the preview in a browser. */
const at = (key: string) => 'deepwork-' + key;

export const secret = {
  read: (key: string): string | null => { try { return localStorage.getItem(at(key)); } catch { return null; } },
  write: (key: string, value: string | null) => {
    try { if (value === null) localStorage.removeItem(at(key)); else localStorage.setItem(at(key), value); } catch { /* private window */ }
  },
};

export function read<V>(key: string): V | null {
  try { return JSON.parse(localStorage.getItem(at(key)) || 'null') as V | null; } catch { return null; }
}

export function write(key: string, value: unknown) {
  secret.write(key, value === null || value === undefined ? null : JSON.stringify(value));
}
