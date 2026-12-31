/** The customer's own data: the text file they can take along, and settings that are kept. */
import { asText } from '@/lib/mydata';
import { setToken } from '@/lib/api';
import { changeMe, refreshMe, session, signInWithCode } from '@/lib/session';
import { shareText } from '@/lib/share';
import { me, NOW } from './answers';
import { answer, sorry, startServer } from './server';

const mockFiles = new Map<string, string>(), mockShared: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string;
    constructor(dir: string, name: string) { this.uri = `${dir}/${name}`; }
    get exists() { return mockFiles.has(this.uri); }
    create() { if (this.exists) throw new Error('already there'); mockFiles.set(this.uri, ''); }
    delete() { mockFiles.delete(this.uri); }
    writeSync(text: string) { mockFiles.set(this.uri, text); }
    async write(text: string) { await new Promise((r) => setTimeout(r, 5)); this.writeSync(text); }
  },
}));
jest.mock('expo-sharing', () => ({ shareAsync: async (uri: string) => { mockShared.push(mockFiles.get(uri)!); } }));
beforeEach(() => { startServer(); setToken('token-1'); });

test('the text is in the file before the phone asks where to send it, also the second time', async () => {
  await shareText('deepwork-my-data.txt', 'first');
  await shareText('deepwork-my-data.txt', 'second');
  expect(mockShared).toEqual(['first', 'second']);
});

test('"Download my data" reads like a letter, not like a program', () => {
  const text = asText({
    made_on: new Date(NOW).toISOString(),
    account: { name: 'Sara Ahmed', email: 'sara@bloom.example', phone: '', sign_in: 'With Google' },
    settings: { language: 'English', how_fast_fin_speaks: 'Normal', captions_in_calls: true, offers_and_news: false },
    orders: [{ number: 'DW-2026-0043', service: 'Business Website', updates: [{ at: '2026-12-31T08:00:00Z', text: 'Pages are built.\nMore soon.' }] }],
    calls: [{ ref: 'c_12', transcript: [{ at: '0:05', who: 'You', text: 'Hi there' }] }],
    call_backs: [],
  });
  expect(text.split('\n')).toEqual([
    'Everything DeepWork keeps about me', 'Made on 31 December 2026, 3:00 pm', '',
    'ACCOUNT', '  Name: Sara Ahmed', '  Email: sara@bloom.example', '  Sign in: With Google', '',
    'SETTINGS', '  Language: English', '  How fast Fin speaks: Normal', '  Captions in calls: yes', '  Offers and news: no', '',
    'ORDERS', '  - Number: DW-2026-0043', '    Service: Business Website', '    Updates:', '      - At: 31 December 2026, 1:00 pm', '        Text: Pages are built.', '          More soon.', '',
    'CALLS', '  - Ref: c_12', '    Transcript:', '      - 0:05 You: Hi there', '',
    'CALL BACKS', '  Nothing kept', '',
  ]);
});

test('a setting changed while the account is still loading is not overwritten', async () => {
  answer({ 'POST /api/app/auth/verify': { token: 'token-1', me } });
  await signInWithCode('sara@bloom.example', '123456', 'Sara');
  expect(session().me?.settings.captions).toBe(true);
  let late = (_: object) => {};
  answer({ 'GET /api/app/me': () => new Promise((done) => { late = done; }), 'PATCH /api/app/me': { ...me, settings: { ...me.settings, captions: false } } });
  const loading = refreshMe();
  await changeMe({ settings: { captions: false } });
  late(me);                                               // as it was before the change
  await loading;
  expect(session().me?.settings.captions).toBe(false);

  answer({ 'PATCH /api/app/me': sorry(500, 'Something went wrong on our side.') });
  await expect(changeMe({ settings: { news: true } })).rejects.toThrow('Something went wrong on our side.');
  expect(session().me?.settings).toMatchObject({ captions: false, news: false });       // what did not work is taken back
});
