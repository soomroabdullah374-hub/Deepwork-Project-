/** The little of Node that the tests use. (@types/node would change what the app's own timers return.) */
declare module 'node:crypto' {
  export function randomBytes(n: number): Uint8Array;
  export function createHash(kind: 'sha256'): { update(text: string): { digest(as: 'hex'): string } };
}
