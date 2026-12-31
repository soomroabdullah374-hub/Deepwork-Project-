/** What a call needs around the other screens: the line that leads back to it, the way on when it ends, and calls that come in. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '@/lib/api';
import { useEvery } from '@/lib/data';
import { useMe, useSession } from '@/lib/session';
import { timer } from '@/lib/words';
import { A, Col, Grow, Row } from '@/ui/box';
import { Icon, I } from '@/ui/icon';
import { Above } from '@/ui/keyboard';
import { EASE, blink, fade, rise, run } from '@/ui/motion';
import { Ring, Ripples } from '@/ui/ring';
import { useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { BLUSH, BRICK, CREAM, LEAF, NIGHT, PALE, RUST, SKY, WHITE } from '@/ui/theme';
import { call, clearCall, endCall, startCall, useCallPart } from './engine';
import { ringPhone } from './ringer';

type Incoming = { ref: string; by: string; ini: string; secs: number };
let look = () => {};
/** Somebody may be calling: ask the server now. */
export const lookForCall = () => look();

export function AroundCalls({ children }: { children: ReactNode }) {
  const router = useRouter(), path = usePathname(), insets = useSafeAreaInsets();
  const phase = useCallPart('phase'), end = useCallPart('end');
  const here = path === '/call', bar = !here && (phase === 'live' || phase === 'connecting');

  const { token } = useSession();
  useEffect(() => { if (!token) endCall(); }, [token]);

  const where = useRef(here);
  useEffect(() => { where.current = here; });
  useEffect(() => {
    if (!end) return;
    const summary = `/call/${end.ref}` as const, up = where.current;
    if (end.said && up) router.replace(summary);
    else if (end.said) router.push(summary);
    else if (up) { if (router.canGoBack()) router.back(); else router.replace('/'); }
    if (!up) clearCall();   // the call screen does that itself, once it is gone
  }, [end, router]);

  return (
    <>
      {bar && <Line />}
      <Above value={bar ? LINE_HEIGHT + insets.top : 0}>
        <SafeAreaInsetsContext.Provider value={bar ? { ...insets, top: 0 } : insets}><View style={{ flex: 1 }}>{children}</View></SafeAreaInsetsContext.Provider>
      </Above>
      <Incoming />
    </>
  );
}

const LINE_HEIGHT = 44;
/** The microphone is on, so every other screen says so. */
function Line() {
  const top = useSafeAreaInsets().top;
  const since = useCallPart('since'), person = useCallPart('person'), muted = useCallPart('muted'), lost = useCallPart('lost');
  const [now, setNow] = useState(() => Date.now());
  useEvery(500, () => setNow(Date.now()));
  const t = lost ? 'Reconnecting' : !since ? 'Connecting' : `On a call with ${person?.state === 'joined' ? person.name : 'Fin'}${muted ? ', muted' : ''}`;
  return (
    <Tap to="/call" label={`${t}. Back to the call`} press={1} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: LINE_HEIGHT + top, paddingTop: top, paddingHorizontal: 16, backgroundColor: BLUSH }}>
      <A style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: RUST }, !muted && run(blink(), 1800, { ease: 'ease-in-out', loop: true })]} />
      <T s={13} w={600} c={BRICK} numberOfLines={1} style={{ flexShrink: 1 }}>{t}</T>
      {!!since && <T s={13} c={BRICK} style={{ fontVariant: ['tabular-nums'] }}>{timer(now - since)}</T>}
      <Grow />
      <T s={13} w={600} c={BRICK}>Back to the call</T>
      <Icon d={I.next} s={14} w={2.4} c={BRICK} />
    </Tap>
  );
}

function Incoming() {
  const { token } = useSession();
  const [who, setWho] = useState<Incoming | null>(null);
  const said = useRef('');      // the call that was just answered or declined
  const free = useCallPart('phase') === 'off';
  const ask = useCallback(async () => {
    if (!token || AppState.currentState !== 'active' || call().phase !== 'off') { setWho(null); return; }
    try {
      const { call: c } = await app<{ call: Incoming | null }>('GET', '/ringing');
      setWho(c && c.ref !== said.current && call().phase === 'off' ? c : null);
    } catch { /* no connection: no call either */ }
  }, [token]);
  useEffect(() => { look = () => void ask(); return () => { look = () => {}; }; }, [ask]);
  useEvery(token && free ? (who ? 2500 : 10_000) : 0, () => void ask());
  useEffect(() => {
    if (!token) return;
    const first = setTimeout(() => void ask(), 300);
    const back = AppState.addEventListener('change', (s) => { if (s === 'active') void ask(); });
    return () => { clearTimeout(first); back.remove(); };
  }, [token, ask]);
  if (!who || !free) return null;
  return <Calling key={who.ref} who={who} gone={() => { said.current = who.ref; setWho(null); }} />;
}

/** "Amina Khan is calling" */
function Calling({ who, gone }: { who: Incoming; gone: () => void }) {
  const router = useRouter(), { settings } = useMe(), edges = useEdges(18, 40);
  useEffect(() => ringPhone(), []);
  useEffect(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => true); return () => b.remove(); }, []);
  const answer = () => { gone(); router.push('/call'); void startCall({ lang: settings.lang, captions: settings.captions, answer: who.ref }); };
  const decline = () => { gone(); void app('POST', `/ringing/${who.ref}/decline`).catch(() => {}); };
  return (
    <A role="alertdialog" aria-label={`${who.by} is calling`} style={[{ position: 'absolute', inset: 0, backgroundColor: NIGHT, paddingTop: edges.top + 40, paddingBottom: edges.bottom, paddingHorizontal: 40, alignItems: 'center' }, run(fade, 250)]}>
      <StatusBar style="light" />
      <A style={[{ alignItems: 'center', gap: 6 }, run(rise(10), 500, { ease: EASE })]}>
        <T s={14} c={PALE}>DeepWork</T>
        <H s={34} l={40} c={CREAM} center>{who.by}</H>
        <T s={15} c={PALE}>is calling you</T>
      </A>
      <View style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
        <Ripples size={190} color="rgba(217,119,87,0.5)" ms={2200} count={3} gap={550} opacity={0.55} />
        <Ring size={150} line={13} turn={12000} draw={[1100, 500, 900]} />
        <View style={{ position: 'absolute', width: 76, height: 76, borderRadius: 38, backgroundColor: SKY, alignItems: 'center', justifyContent: 'center' }}><T f="serif" w={600} s={30}>{who.ini}</T></View>
      </View>
      <Row style={{ alignSelf: 'stretch', justifyContent: 'space-between' }}>
        <Big t="Decline" icon={I.hangUp} bg={RUST} c={WHITE} onPress={decline} />
        <Big t="Answer" icon={I.phone} bg={LEAF} c={NIGHT} onPress={answer} />
      </Row>
    </A>
  );
}

function Big({ t, icon, bg, c, onPress }: { t: string; icon: string; bg: string; c: string; onPress: () => void }) {
  return (
    <Tap label={t} press={0.94} onPress={onPress} style={{ width: 84 }}>
      <Col g={10} style={{ alignItems: 'center' }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon d={icon} s={30} w={2.1} c={c} /></View>
        <T s={14} w={600} c={CREAM}>{t}</T>
      </Col>
    </Tap>
  );
}
