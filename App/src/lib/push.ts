/** Notifications: order updates, answers from the team, and calls from the team. */
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { app } from './api';
import { load } from './data';

export type Allowed = 'yes' | 'no' | 'ask' | 'none';
let mine = '';

type Extra = { link?: unknown; kind?: unknown };
const extra = (n: Notifications.Notification): Extra => (n.request.content.data ?? {}) as Extra;
const linkOf = (n: Notifications.Notification) => { const l = extra(n).link; return typeof l === 'string' && /^\/(?!\/)/.test(l) ? l : ''; };

/** The screen that shows this kind of news itself while it is open. */
let looking = { link: '', path: '' };

Notifications.setNotificationHandler({
  // while the app is open, a call shows the app's own "is calling" screen instead of a notification
  handleNotification: async (n) => {
    const seen = !!looking.link && linkOf(n) === looking.link;
    if (seen) void load(looking.path);
    const show = extra(n).kind !== 'call' && !seen;
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

async function makeChannels() {
  if (Platform.OS !== 'android') return;
  const { HIGH, MAX, DEFAULT } = Notifications.AndroidImportance;
  await Notifications.setNotificationChannelAsync('updates', { name: 'Order updates', importance: DEFAULT, lightColor: '#D97757' });
  await Notifications.setNotificationChannelAsync('messages', { name: 'Answers and reminders', importance: HIGH, lightColor: '#D97757' });
  await Notifications.setNotificationChannelAsync('calls', {
    name: 'Calls from the team', importance: MAX, sound: 'ring.wav', lightColor: '#D97757', vibrationPattern: [0, 800, 600, 800, 600, 800],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function pushAllowed(): Promise<Allowed> {
  if (!Device.isDevice) return 'none';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'yes' : p.canAskAgain ? 'ask' : 'no';
}

/** Tells the server where to reach this phone. Quietly does nothing when notifications are off. */
export async function registerPush() {
  try {
    if ((await pushAllowed()) !== 'yes') return;
    await makeChannels();
    const projectId = Constants.easConfig?.projectId ?? (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
    mine = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    await app('POST', '/me/push', { token: mine, platform: Platform.OS });
  } catch { /* tried again the next time the app opens */ }
}

/** Asks once, at a moment when it makes sense (a call was booked, an order was sent). True when notifications are on. */
export async function askForPush(): Promise<boolean> {
  if (!Device.isDevice) return false;
  await makeChannels(); // Android 13 only shows its question once a channel exists
  let ok = (await pushAllowed()) === 'yes';
  if (!ok) ok = (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })).granted;
  if (ok) await registerPush();
  return ok;
}

/** Signing out: this phone's address, so the server stops writing to it. */
export async function forgetPush(): Promise<string> {
  const was = mine; mine = '';
  await clearDelivered();
  return was;
}

export async function clearDelivered() {
  try { await Notifications.dismissAllNotificationsAsync(); } catch { /* nothing to clear */ }
}

/** While the screen at `link` is open, news about it goes straight into that screen (`path` is asked again), and what already arrived is put away. */
export function lookingAt(link: string, path: string): () => void {
  const mine = looking = { link, path };
  Notifications.getPresentedNotificationsAsync()
    .then((all) => Promise.all(all.filter((n) => linkOf(n) === link).map((n) => Notifications.dismissNotificationAsync(n.request.identifier)))).catch(() => {});
  return () => { if (looking === mine) looking = { link: '', path: '' }; };
}

/** `open` gets the screen a tapped notification leads to, `ring` runs when somebody calls while the app is open. */
export function listenForPush(open: (link: string) => void, ring: () => void): () => void {
  const first = Notifications.getLastNotificationResponse();
  if (first) { Notifications.clearLastNotificationResponse(); const l = linkOf(first.notification); if (l) open(l); }
  const tapped = Notifications.addNotificationResponseReceivedListener((r) => { const l = linkOf(r.notification); if (l) open(l); });
  const came = Notifications.addNotificationReceivedListener((n) => { if (extra(n).kind === 'call') ring(); });
  return () => { tapped.remove(); came.remove(); };
}
