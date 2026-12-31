import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { AroundCalls, lookForCall } from '@/call/around';
import { load } from '@/lib/data';
import { keepForLater, screenFor, takeWanted } from '@/lib/links';
import { listenForPush, registerPush } from '@/lib/push';
import { refreshMe, session, useSession } from '@/lib/session';
import { readMotionSetting } from '@/ui/motion';
import { CREAM, FONTS, NIGHT } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

/** Links into the app keep the home screen underneath, so "back" has somewhere to go. */
export const unstable_settings = session().token ? { anchor: '(tabs)' } : {};

export default function App() {
  const [fonts, failed] = useFonts(FONTS);
  const [asked, setAsked] = useState(false);
  useEffect(() => { void readMotionSetting().then(() => setAsked(true)); }, []);
  const ready = asked && (fonts || !!failed);
  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  return ready ? <Screens /> : null;
}

function Screens() {
  const router = useRouter();
  const { token } = useSession();

  useEffect(() => {
    if (!token) return;
    void refreshMe().catch(() => {});
    void registerPush();
    void load('/public/site');
    const first = setTimeout(() => { const to = takeWanted(); if (to) router.push(to); }, 50); // the screens behind the sign-in are there now
    const seen = AppState.addEventListener('change', (s) => { if (s === 'active') void refreshMe().catch(() => {}); });
    return () => { clearTimeout(first); seen.remove(); };
  }, [token, router]);

  useEffect(() => listenForPush(
    (link) => { const to = screenFor(link); if (!to) return; if (session().token) router.push(to); else keepForLater(to); },
    lookForCall,
  ), [router]);

  return (
    <View style={{ flex: 1, backgroundColor: token ? CREAM : NIGHT }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <AroundCalls>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: CREAM } }}>
            <Stack.Protected guard={!!token}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              {['call/index', 'call/[ref]', 'chat', 'service/[code]', 'order/[number]', 'callback', 'request', 'work'].map((name) => <Stack.Screen key={name} name={name} />)}
            </Stack.Protected>
            <Stack.Protected guard={!token}>
              <Stack.Screen name="welcome" options={{ animation: 'fade', contentStyle: { backgroundColor: NIGHT } }} />
            </Stack.Protected>
          </Stack>
        </AroundCalls>
      </View>
    </View>
  );
}
