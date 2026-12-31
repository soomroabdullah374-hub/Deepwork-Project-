/** From the first start to the home screen, out again, and back in with Google. */
import { act } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { createHash } from 'node:crypto';
import { me } from './answers';
import { kept } from './keys';
import { tap } from './notifications';
import { open, press, sees, type, wait, watchForComplaints } from './phone';
import { answer, asked, bodyOf, sorry } from './server';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-crypto', () => {
  const { randomBytes, createHash: hash } = require('node:crypto') as typeof import('node:crypto');
  return { CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, getRandomBytes: (n: number) => new Uint8Array(randomBytes(n)), digestStringAsync: async (_: string, t: string) => hash('sha256').update(t).digest('hex') };
});
watchForComplaints();

test('sign in with a code by email, and sign out', async () => {
  answer({
    'POST /api/app/auth/code': { ok: true, email: 'sara@bloom.example', minutes: 10 }, 'POST /api/app/auth/signout': { ok: true },
    'POST /api/app/auth/verify': (b) => ((b as { code: string }).code === '123456' ? { token: 'token-9', me } : sorry(400, 'That code is not right. Check the email and try again.')),
  });
  await open('/');
  expect(sees('Talk to Fin. No phone line needed.')).toBe(true);
  expect(asked.filter((a) => a.what.startsWith('GET /api/app/') && !a.what.endsWith('/auth/options'))).toEqual([]);       // nothing private is asked for before the sign-in
  await press('Get started');
  await press('Allow microphone');
  await type('Your first name', 'sara');
  expect(sees('Hi Sara, Fin here from DeepWork.')).toBe(true);
  await press('Continue with email');
  await type('Your email address', 'sara@bloom.example');
  await press('Send my code');
  expect(sees('Check your email')).toBe(true);
  await type('Six-digit code', '000000');
  expect(sees('That code is not right.')).toBe(true);
  expect(kept.has('session')).toBe(false);
  await type('Six-digit code', '123456');
  await wait(1500);
  expect(sees('Good afternoon, Sara')).toBe(true);
  expect(bodyOf('POST /api/app/auth/verify')).toMatchObject({ email: 'sara@bloom.example', code: '123456', name: 'Sara' });
  expect(kept.get('session')).toBe('token-9');
  expect(asked.at(-1)?.token).toBe('token-9');

  await act(async () => { tap({ link: '/order/DW-2026-0043' }); });       // a notification opens its order
  await wait();
  expect(sees('Expected by, 14 days from now')).toBe(true);
  for (const link of ['https://evil.example/', '//evil.example/', 7]) await act(async () => { tap({ link }); });
  await wait();
  expect(sees('Expected by, 14 days from now')).toBe(true);

  await act(async () => { tap({ link: '/account' }); });
  await wait();
  await press('Sign out');
  await wait(1500);
  expect(sees('Talk to Fin. No phone line needed.')).toBe(true);
  expect(kept.has('session')).toBe(false);
  expect(sees('Bloom Bakery')).toBe(false);
});

test('Google sends back a one-time code, which only works with the secret of this phone', async () => {
  const google = jest.mocked(WebBrowser.openAuthSessionAsync);
  answer({ 'POST /api/app/auth/google/finish': { token: 'token-g', me } });
  await open('/');
  await press('I already have an account');
  google.mockResolvedValueOnce({ type: 'cancel' } as never);
  await press('Continue with Google');
  expect(sees('Welcome back')).toBe(true);                     // they closed Google's page: nothing happens
  google.mockResolvedValueOnce({ type: 'success', url: 'deepwork://auth?code=one%2Ftime' });
  await press('Continue with Google');
  await wait(1500);
  expect(sees('Good afternoon, Sara')).toBe(true);
  const sent = bodyOf('POST /api/app/auth/google/finish') as { code: string; verifier: string }, url = new URL(google.mock.calls[1]![0]);
  expect(sent.code).toBe('one/time');
  expect(sent.verifier).toMatch(/^[0-9a-f]{64}$/);
  expect(url.searchParams.get('challenge')).toBe(createHash('sha256').update(sent.verifier).digest('hex'));
  expect(url.searchParams.get('return_to')).toBe('deepwork://auth');
  expect(url.href).not.toContain(sent.verifier);
  expect(kept.get('session')).toBe('token-g');
});
