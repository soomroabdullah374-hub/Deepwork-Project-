import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { askForMic } from '@/call/permission';
import { app, problem } from '@/lib/api';
import { sendCode, signInWithCode, signInWithGoogle } from '@/lib/session';
import { cap } from '@/lib/words';
import { A, Col, Grow, Row } from '@/ui/box';
import { Button, Link } from '@/ui/button';
import { Icon } from '@/ui/icon';
import { useKeyboard } from '@/ui/keyboard';
import { Logo } from '@/ui/logo';
import { EASE, bar, glide, rise, run } from '@/ui/motion';
import { Ring, Ripples } from '@/ui/ring';
import { Screen, Scroll, useEdges } from '@/ui/screen';
import { Field, H, T, type Input } from '@/ui/text';
import { CLAY, COAL, CREAM, EDGE, INK, LEAF, MIST, NIGHT, OAT, PALE, PEACH } from '@/ui/theme';

/** Three steps for somebody new; "I already have an account" goes straight to signing in. */
type Step = 'hello' | 'mic' | 'name' | 'again' | 'email' | 'code';
const PLACE: Record<Step, number> = { hello: 0, mic: 1, name: 2, again: 2, email: 2, code: 2 };
const RIM = '#4A4943';
const MAIL = 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2.5 7l9.5 7 9.5-7';

export default function Welcome() {
  const edges = useEdges(22, 30);
  const { height } = useWindowDimensions();
  const typing = useKeyboard();
  const [step, setStep] = useState<Step>('hello');
  const [from, setFrom] = useState<Step>('name');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [ways, setWays] = useState({ email: true, google: false });
  const [busy, setBusy] = useState<'' | 'mic' | 'google' | 'email' | 'code'>('');
  const [said, setSaid] = useState('');
  const [again, setAgain] = useState(false);
  const codeField = useRef<Input>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return; // the preview in a browser has no way back from Google
    void app<{ email: boolean; google: boolean }>('GET', '/auth/options').then(setWays, () => {});
  }, []);

  const go = (to: Step) => { setSaid(''); setBusy(''); setStep(to); };
  const back = (): boolean => {
    if (step === 'hello') return false;
    go(step === 'mic' || step === 'again' ? 'hello' : step === 'name' ? 'mic' : step === 'email' ? from : 'email');
    return true;
  };
  const goBack = useRef(back);
  useEffect(() => { goBack.current = back; });
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => goBack.current()); return () => s.remove(); }, []);

  const attempt = async (what: 'google' | 'email' | 'code', f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(what); setSaid('');
    try { await f(); } catch (e) { setSaid(problem(e)); }
    setBusy('');
  };
  const mail = email.trim();
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail);
  const send = () => {
    if (!mailOk) { setSaid('Enter an email address like sara@example.com.'); return; }
    void attempt('email', async () => { await sendCode(mail); setCode(''); setAgain(step === 'code'); if (step !== 'code') go('code'); });
  };
  const enter = (digits: string) => {
    const d = digits.replace(/\D/g, '').slice(0, 6);
    setCode(d); setSaid('');
    if (d.length === 6) void attempt('code', async () => { try { await signInWithCode(mail, d, from === 'name' ? nice : ''); } catch (e) { setCode(''); throw e; } });
  };

  const nice = cap(name.trim());
  const place = PLACE[step];
  // the picture gets smaller on short phones, and makes room for the keyboard
  const stage = typing ? 0 : Math.max(120, Math.min(280, height - edges.top - edges.bottom - 512));
  const google = ways.google && (
    <Button t="Continue with Google" h={58} r={18} s={16} bg={CREAM} c={INK} busy={busy === 'google'} before={<Google />} onPress={() => void attempt('google', () => signInWithGoogle(from === 'name' ? nice : ''))} />
  );
  const byMail = (where: Step) => (
    <Button t="Continue with email" h={ways.google ? 52 : 58} r={18} s={16} w={ways.google ? 600 : 700} bg={ways.google ? NIGHT : CREAM} c={ways.google ? CREAM : INK} line={ways.google ? RIM : undefined}
      onPress={() => { setFrom(where); go('email'); }} />
  );
  const wrong = said ? <T s={14} l={21} c={PEACH} role="alert">{said}</T> : null;

  return (
    <Screen dark>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Scroll bounces={false} contentContainerStyle={{ flexGrow: 1, paddingTop: edges.top, paddingBottom: typing ? 14 : edges.bottom, paddingHorizontal: 22 }}>
          <Row g={10}>
            <Logo size={20} dark />
            <Grow />
            <Row g={6} role="img" aria-label={`Step ${place + 1} of 3`}>
              {[0, 1, 2].map((k) => <A key={k} style={[{ height: 6, borderRadius: 3, width: k === place ? 22 : 6, backgroundColor: k <= place ? CLAY : RIM }, glide(['width', 'backgroundColor'], 300)]} />)}
            </Row>
          </Row>

          <View aria-hidden style={{ height: stage, overflow: typing ? 'hidden' : 'visible', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 280, height: 280, alignItems: 'center', justifyContent: 'center', transform: [{ scale: stage / 280 }] }}>
              <Ripples size={170} color="rgba(217,119,87,0.5)" ms={2800} from={0.75} opacity={0.5} />
              {(step === 'hello' || step === 'again') && <Ring size={150} line={13} turn={14000} wait={1400} draw={[1200, 500, 1000]} />}
              {step === 'mic' && (
                <Disc bg={CLAY}>
                  <Row g={4}>{[34, 52, 40, 58, 30].map((h, k) => <A key={h} style={[{ width: 6, height: h, borderRadius: 3, backgroundColor: NIGHT }, run(bar(0.3), 800, { ease: 'ease-in-out', loop: true, delay: k * 120 })]} />)}</Row>
                </Disc>
              )}
              {step === 'name' && <Disc bg={OAT}><T f="serif" s={54} l={66} w={600} c={NIGHT}>{nice ? nice[0]!.toUpperCase() : '?'}</T></Disc>}
              {(step === 'email' || step === 'code') && <Disc bg={step === 'code' ? CLAY : OAT}><Icon d={MAIL} s={54} w={1.6} c={NIGHT} /></Disc>}
            </View>
          </View>

          <A key={step} style={[{ flex: 1, gap: 14 }, run(rise(16), 500, { ease: EASE })]}>
            {step === 'hello' && <>
              <H s={38} l={44} ls={-0.02} c={CREAM}>Talk to Fin. No phone line needed.</H>
              <T s={16} l={25} c={MIST}>Open the app and speak. Fin prices your project, takes your order and keeps you posted.</T>
              <Sample />
              <Grow />
              <Button t="Get started" h={58} r={18} s={17} onPress={() => go('mic')} />
              <Link t="I already have an account" line onPress={() => go('again')} />
            </>}
            {step === 'mic' && <>
              <H s={36} l={42} ls={-0.02} c={CREAM}>Let Fin hear you</H>
              <T s={16} l={25} c={MIST}>The microphone is used only while you are on a call with Fin. You can always type instead.</T>
              <Col g={8} style={{ padding: 14, borderRadius: 16, backgroundColor: COAL }}>
                <T s={14} l={21} c="#E6E1D6">Calls are recorded only if you allow it in Account.</T>
                <T s={14} l={21} c="#E6E1D6">A person can listen only to check Fin&apos;s answers.</T>
              </Col>
              <Grow />
              <Button t="Allow microphone" h={58} r={18} s={17} busy={busy === 'mic'} onPress={() => { setBusy('mic'); void askForMic().catch(() => {}).then(() => go('name')); }} />
              <Link t="Not now, I will type" onPress={() => go('name')} />
            </>}
            {step === 'name' && <>
              <H s={36} l={42} ls={-0.02} c={CREAM}>What should Fin call you?</H>
              <Box label="Your first name"><Field aria-label="Your first name" value={name} onChangeText={setName} placeholder="Sara" autoComplete="given-name" textContentType="givenName" autoCapitalize="words" maxLength={40} returnKeyType="done" s={17} c={CREAM} style={INPUT} /></Box>
              <T s={14} l={21} c={PALE}>{nice ? `Fin will start each call with: "Hi ${nice}, Fin here from DeepWork."` : 'Fin uses it to greet you on every call.'}</T>
              {wrong}
              <Grow />
              {google}
              {byMail('name')}
            </>}
            {step === 'again' && <>
              <H s={36} l={42} ls={-0.02} c={CREAM}>Welcome back</H>
              <T s={16} l={25} c={MIST}>Sign in the way you did before. Your orders, calls and messages are waiting for you.</T>
              {wrong}
              <Grow />
              {google}
              {byMail('again')}
              <Link t="I am new here" line onPress={() => go('mic')} />
            </>}
            {step === 'email' && <>
              <H s={36} l={42} ls={-0.02} c={CREAM}>What is your email?</H>
              <Box label="Your email address"><Field aria-label="Your email address" value={email} onChangeText={(t) => { setEmail(t); setSaid(''); }} onSubmitEditing={send} placeholder="sara@example.com" inputMode="email" autoComplete="email" textContentType="emailAddress" autoCapitalize="none" autoCorrect={false} autoFocus returnKeyType="next" s={17} c={CREAM} style={INPUT} /></Box>
              <T s={14} l={21} c={PALE}>We send you a six-digit code. There is no password to remember.</T>
              {wrong}
              <Grow />
              <Button t="Send my code" h={58} r={18} s={17} busy={busy === 'email'} onPress={send} />
              <Link t="Back" onPress={back} />
            </>}
            {step === 'code' && <>
              <H s={36} l={42} ls={-0.02} c={CREAM}>Check your email</H>
              <T s={16} l={25} c={MIST}>We sent a code to <T c={CREAM} w={600}>{mail}</T>. It works for 10 minutes.</T>
              <View>
                <Row g={8} aria-hidden>
                  {[0, 1, 2, 3, 4, 5].map((k) => (
                    <View key={k} style={{ flex: 1, height: 58, borderRadius: 16, borderWidth: 1.5, borderColor: k === code.length ? CLAY : RIM, backgroundColor: COAL, alignItems: 'center', justifyContent: 'center' }}>
                      <T f="serif" s={26} l={34} w={600} c={CREAM}>{code[k] ?? ''}</T>
                    </View>
                  ))}
                </Row>
                <Field ref={codeField} aria-label="Six-digit code" value={code} onChangeText={enter} inputMode="numeric" autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'} textContentType="oneTimeCode" autoFocus caretHidden maxLength={9}
                  c="transparent" selectionColor="transparent" style={{ position: 'absolute', inset: 0, opacity: Platform.OS === 'ios' ? 0.02 : 1, backgroundColor: 'transparent' }} />
              </View>
              {wrong ?? (again ? <T s={14} l={21} c={LEAF} aria-live="polite">A new code is on its way.</T> : null)}
              <Grow />
              <Button t={busy === 'email' ? 'Sending a new code' : 'Send a new code'} h={52} r={18} w={600} bg={NIGHT} c={CREAM} line={RIM} busy={!!busy} onPress={send} />
              <Link t="Use another email" onPress={back} />
            </>}
          </A>
        </Scroll>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const INPUT = { height: 54, paddingHorizontal: 16, borderWidth: 1.5, borderColor: RIM, borderRadius: 16, backgroundColor: COAL } as const;

const Box = ({ label, children }: { label: string; children: React.ReactNode }) => <Col g={8}><T s={14} c={MIST} aria-hidden>{label}</T>{children}</Col>;

function Disc({ bg, children }: { bg: string; children: React.ReactNode }) {
  return <A style={[{ width: 132, height: 132, borderRadius: 66, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, run(rise(16), 500)]}>{children}</A>;
}

const HIDE = { to: { opacity: 0 } };

/** A short talk with Fin that plays once. */
function Sample() {
  return (
    <View role="img" aria-label="Example: you ask how much a logo is, Fin answers 300 dollars, ready in about 7 days"
      style={{ gap: 8, marginTop: 4, padding: 14, borderRadius: 20, backgroundColor: COAL, borderWidth: 1, borderColor: EDGE }}>
      <A style={[{ alignSelf: 'flex-end', maxWidth: '87%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderBottomRightRadius: 6, backgroundColor: CREAM }, run(rise(16), 500, { delay: 1200 })]}>
        <T s={15} l={21}>How much is a logo?</T>
      </A>
      <View style={{ alignItems: 'flex-start' }}>
        <A style={[{ position: 'absolute', left: 0, top: 0 }, run(HIDE, 100, { ease: 'linear', delay: 3000 })]}>
          <A style={[{ flexDirection: 'row', gap: 4, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, borderBottomLeftRadius: 6, backgroundColor: EDGE }, run(rise(16), 400, { delay: 1800 })]}>
            {[0, 150, 300].map((d) => <A key={d} style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: PALE, opacity: 0.3 }, run(DOTS, 1000, { ease: 'ease-in-out', loop: true, delay: d })]} />)}
          </A>
        </A>
        <A style={[{ maxWidth: '93%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderBottomLeftRadius: 6, backgroundColor: CLAY }, run(rise(16), 500, { delay: 3000 })]}>
          <T s={15} l={21} c={NIGHT}>$300, ready in about 7 days. Want me to start it?</T>
        </A>
      </View>
      <Row g={6}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: LEAF }} />
        <T s={12} c={PALE}>Spoken out loud, in English or Urdu</T>
      </Row>
    </View>
  );
}
const DOTS = { '0%': { opacity: 0.3 }, '50%': { opacity: 1 }, '100%': { opacity: 0.3 } };

const Google = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" aria-hidden>
    <Path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#6A9BCC" />
    <Path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" fill="#788C5D" />
    <Path d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z" fill="#D9A441" />
    <Path d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9z" fill="#B5532F" />
  </Svg>
);
