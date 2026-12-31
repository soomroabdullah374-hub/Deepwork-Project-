import { keepForLater, screenFor, takeWanted } from '@/lib/links';

test.each([
  ['/order/DW-2026-0042', '/order/DW-2026-0042'],
  ['deepwork://call/c_0123', '/call/c_0123'],
  ['/call?answer=c_7', '/call?answer=c_7'],
  ['/callback?id=12', '/callback?id=12'],
  ['https://deepwork.example/get-app', '/call'],
  ['https://deepwork.example/get-app?open=callback', '/callback'],
  ['https://deepwork.example/get-app/?utm=x&open=c_0123', '/call/c_0123'],
  ['deepwork://service/VID-002', '/service/VID-002'],
  ['/', '/'],
])('%s opens %s', (link, screen) => expect(screenFor(link)).toBe(screen));

test.each(['deepwork://auth?code=abc', 'https://deepwork.example/admin', '/order/1', '/call/../../x', 'javascript:alert(1)', '/service/video'])('%s opens nothing', (link) => expect(screenFor(link)).toBeNull());

test('a screen asked for before signing in is opened once', () => {
  keepForLater('/chat');
  expect([takeWanted(), takeWanted()]).toEqual(['/chat', null]);
});
