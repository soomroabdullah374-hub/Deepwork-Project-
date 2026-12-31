/** Notifications on the phone. */
import { Platform } from 'react-native';
import { askForPush, forgetPush, listenForPush, lookingAt } from '@/lib/push';
import { setToken } from '@/lib/api';
import { arrive, handler, news, phone, tap } from './notifications';
import { asked, bodyOf, startServer } from './server';

jest.mock('expo-device', () => ({ isDevice: true }));
beforeEach(() => { startServer(); setToken('token-1'); phone.did.length = 0; phone.granted = false; });
const shows = async (data: Record<string, unknown>) => { const h = await handler.handleNotification(news(data)); expect(h.shouldPlaySound).toBe(h.shouldShowBanner); return h.shouldShowBanner; };

test('the phone asks once there is a reason, and only then tells the server where to write', async () => {
  expect(await askForPush()).toBe(false);
  expect(asked).toEqual([]);
  phone.granted = true;
  expect(await askForPush()).toBe(true);
  expect(bodyOf('POST /api/app/me/push')).toEqual({ token: 'ExponentPushToken[test]', platform: Platform.OS });
  // Android shows its question only when a channel exists already
  if (Platform.OS === 'android') expect(phone.did.slice(0, 4)).toEqual(['channel updates', 'channel messages', 'channel calls', 'ask']);
  else expect(phone.did[0]).toBe('ask');
  expect(await forgetPush()).toBe('ExponentPushToken[test]');
  expect(await forgetPush()).toBe('');
});

test('news shows on top of the app, but not a call, and not what is on the screen already', async () => {
  expect(await shows({ link: '/order/DW-2026-0043', kind: 'update' })).toBe(true);
  expect(await shows({ link: '/call?answer=c_1', kind: 'call' })).toBe(false);
  const leave = lookingAt('/chat', '/chat');
  expect(await shows({ link: '/chat', kind: 'message' })).toBe(false);
  expect(asked.map((a) => a.what)).toContain('GET /api/app/chat');            // the open chat gets the answer at once
  leave();
  expect(await shows({ link: '/chat', kind: 'message' })).toBe(true);
});

test('a tap opens the screen, also the tap that started the app; a call rings', () => {
  const went: string[] = [], ring = jest.fn();
  phone.first = { notification: news({ link: '/call?answer=c_7', kind: 'call' }) };
  const stop = listenForPush((l) => went.push(l), ring);
  tap({ link: '/orders' }); tap({ link: 'https://evil.example' }); tap({});
  arrive({ link: '/orders', kind: 'update' });
  expect(ring).not.toHaveBeenCalled();
  arrive({ link: '/call?answer=c_8', kind: 'call' });
  expect(ring).toHaveBeenCalledTimes(1);
  expect(went).toEqual(['/call?answer=c_7', '/orders']);
  expect(phone.first).toBe(null);
  stop();
  tap({ link: '/orders' });
  expect(went).toHaveLength(2);
});
