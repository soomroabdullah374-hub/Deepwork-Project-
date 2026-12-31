/** Stands in for the phone's secure store. */
export const kept = new Map<string, string>();
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1;
export const getItem = (k: string) => kept.get(k) ?? null;
export const setItem = (k: string, v: string) => { kept.set(k, v); };
export const deleteItemAsync = async (k: string) => { kept.delete(k); };
