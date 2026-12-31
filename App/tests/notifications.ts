/** Stands in for expo-notifications: a phone whose owner has not been asked yet. */
type Response = { notification: { request: { identifier: string; content: { data: Record<string, unknown> } } } };

export const AndroidImportance = { DEFAULT: 5, HIGH: 6, MAX: 7 };
export const AndroidNotificationVisibility = { PUBLIC: 1 };

export const phone = { granted: false, canAskAgain: true, /** in the order they happened */ did: [] as string[], first: null as Response | null };
type Handler = { handleNotification: (n: Response['notification']) => Promise<{ shouldShowBanner: boolean; shouldPlaySound: boolean }> };
export let handler: Handler;
export const setNotificationHandler = (h: Handler) => { handler = h; };

export const news = (data: Record<string, unknown>): Response['notification'] => ({ request: { identifier: 'n1', content: { data } } });
const tapped = new Set<(r: Response) => void>(), came = new Set<(n: Response['notification']) => void>();
export const tap = (data: Record<string, unknown>) => tapped.forEach((f) => f({ notification: news(data) }));
export const arrive = (data: Record<string, unknown>) => came.forEach((f) => f(news(data)));

const listen = <F>(set: Set<F>) => (f: F) => { set.add(f); return { remove: () => { set.delete(f); } }; };
export const addNotificationResponseReceivedListener = listen(tapped);
export const addNotificationReceivedListener = listen(came);
export const getLastNotificationResponse = () => phone.first;
export const clearLastNotificationResponse = () => { phone.first = null; };

export const getPermissionsAsync = async () => ({ granted: phone.granted, canAskAgain: phone.canAskAgain });
export const requestPermissionsAsync = async () => { phone.did.push('ask'); return { granted: phone.granted, canAskAgain: phone.canAskAgain }; };
export const setNotificationChannelAsync = async (id: string) => { phone.did.push('channel ' + id); };
export const getExpoPushTokenAsync = async () => { phone.did.push('token'); return { data: 'ExponentPushToken[test]' }; };
export const dismissAllNotificationsAsync = async () => {};
export const dismissNotificationAsync = async () => {};
export const getPresentedNotificationsAsync = async () => [];
