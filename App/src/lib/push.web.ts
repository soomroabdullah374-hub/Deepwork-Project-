/** The preview in a browser has no notifications. */
export type Allowed = 'yes' | 'no' | 'ask' | 'none';
export async function pushAllowed(): Promise<Allowed> { return 'none'; }
export async function askForPush(): Promise<boolean> { return false; }
export async function registerPush(): Promise<void> {}
export async function forgetPush(): Promise<string> { return ''; }
export async function clearDelivered(): Promise<void> {}
export function listenForPush(_open: (link: string) => void, _ring: () => void): () => void { return () => {}; }
export function lookingAt(_link: string, _path: string): () => void { return () => {}; }
