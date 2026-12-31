import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, View, type ViewStyle } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { endCall } from '@/call/engine';
import { app, problem } from '@/lib/api';
import { stale, useData } from '@/lib/data';
import { asText } from '@/lib/mydata';
import { askForPush } from '@/lib/push';
import { changeMe, deleteAccount, deleteRecordings, refreshMe, signOut, useMe } from '@/lib/session';
import { shareText } from '@/lib/share';
import type { Lang, PastCall, Settings } from '@/lib/types';
import { cap, day, length } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button, Link } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { rise, run } from '@/ui/motion';
import { Screen, Scroll, useEdges } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { Silent } from '@/ui/silent';
import { Slider } from '@/ui/slider';
import { Switch } from '@/ui/switch';
import { Tap } from '@/ui/tap';
import { Field, H, T, type FieldProps } from '@/ui/text';
import { BLUSH, BRICK, CREAM, GREY, INK, LINE, MINT, NIGHT, OAT, PEACH, PINE, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Note } from '@/ui/wait';

const CARD = { borderRadius: 20, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE, overflow: 'hidden' } as const;
const RULE: ViewStyle = { borderBottomWidth: 1, borderBottomColor: '#EFEDE6' };
const LANGS: [Lang, string, string][] = [['en', 'English', 'English'], ['ur', 'اردو', 'Urdu']];
const SPEEDS = ['Slower', 'Normal', 'Faster'];
const TOGGLES = [
  ['captions', 'Show captions in calls', 'Read along while Fin speaks'], ['recordings', 'Keep call recordings', 'Kept 30 days so a person can check answers'],
  ['updates', 'Order updates', 'A notification when a step changes'], ['news', 'Offers and news', 'At most once a month'],
] as const;
const LINKS = [
  ['Start a project', '/request', I.plus, '#E4EEF7', '#2F5878'], ['Book a call back', '/callback', I.calendar, MINT, PINE], ['Our work', '/work', I.grid, BLUSH, BRICK], ['About and contact', '/about', I.place, '#EFEBF4', '#4E4566'],
] as const;
const TAGS: Record<string, [string, string]> = { Order: [BLUSH, BRICK], Update: [MINT, PINE], 'Call back': ['#E4EEF7', '#2F5878'], Team: ['#EFEBF4', '#4E4566'] };
const FEW = 3;

export default function Account() {
  const me = useMe(), edges = useEdges(18);
  const { data, error, asking, reload } = useData<{ calls: PastCall[] }>('/calls');
  const [wrong, setWrong] = useState(''), [speed, setSpeed] = useState<number | null>(null), [all, setAll] = useState(false), [edit, setEdit] = useState(false), [leaving, setLeaving] = useState(false);
  useFocusEffect(useCallback(() => { void refreshMe().catch(() => {}); }, []));   // a call may have left a recording
  const calls = data?.calls ?? [], shown = all ? calls : calls.slice(0, FEW), s = me.settings;

  const change = (patch: Partial<Settings>) => {
    setWrong('');
    void changeMe({ settings: patch }).catch((e) => setWrong(problem(e))).finally(() => setSpeed(null));
    if (patch.updates || patch.news) void askForPush().catch(() => {});
  };
  const leave = async () => { setLeaving(true); endCall(); await signOut(); };

  return (
    <Screen>
      <Scroll refresh={() => Promise.all([reload(), refreshMe().catch(() => {})])} busy={asking && !data} contentContainerStyle={{ gap: 18, paddingTop: edges.top, paddingHorizontal: 18, paddingBottom: 24 }}>
        <H s={34} l={40} ls={-0.02}>Account</H>
        <Row g={14} style={{ ...CARD, padding: 16, borderRadius: 22 }}>
          <View aria-hidden style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: OAT, alignItems: 'center', justifyContent: 'center' }}>{me.name ? <T f="serif" s={24} w={600}>{me.name[0]!.toUpperCase()}</T> : <Icon d={I.person} s={24} />}</View>
          <Col style={{ flex: 1 }}>
            <T s={17} w={600}>{me.name || me.email}</T>
            <T s={13} c={GREY}>{`${me.business ? `${me.business}, signed` : 'Signed'} in ${me.google ? 'with Google' : 'by email'}`}</T>
          </Col>
          <Tap label="Edit your details" onPress={() => setEdit(true)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: RIM, backgroundColor: CREAM }}><T s={13} w={600}>Edit</T></Tap>
        </Row>

        <Part t="Talking to Fin">
          <Note t={wrong} />
          <View style={CARD}>
            <Row g={12} style={{ ...RULE, minHeight: 77, paddingVertical: 8, paddingHorizontal: 14 }}>
              <Col style={{ flex: 1 }}><T s={15} w={600}>Language</T><T s={12} c={GREY}>Fin can switch mid-call too</T></Col>
              <Row role="radiogroup" aria-label="Language" style={{ padding: 3, borderRadius: 12, backgroundColor: SAND }}>
                {LANGS.map(([k, t, say]) => (
                  <Tap key={k} role="radio" aria-checked={s.lang === k} label={say} onPress={() => { if (s.lang !== k) change({ lang: k }); }} press={0.96}
                    style={[{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 9 }, s.lang === k && { backgroundColor: WHITE, boxShadow: '0 1px 4px rgba(20,20,19,0.1)' }]}>
                    <T s={14} w={600} c={s.lang === k ? INK : GREY}>{t}</T>
                  </Tap>
                ))}
              </Row>
            </Row>
            <Col g={8} style={{ ...RULE, padding: 14 }}>
              <Row style={{ justifyContent: 'space-between' }}><T s={15} w={600}>How fast Fin speaks</T><T s={14} w={600} c={BRICK}>{SPEEDS[speed ?? s.speed]}</T></Row>
              <Slider value={s.speed} words={SPEEDS} label="How fast Fin speaks" show={setSpeed} set={(v) => { setSpeed(v); change({ speed: v as Settings['speed'] }); }} />
              <Row style={{ justifyContent: 'space-between' }}>{SPEEDS.map((t) => <T key={t} s={12} c={GREY}>{t}</T>)}</Row>
              {s.lang === 'ur' && <T s={12} l={17} c={GREY}>This is for English. In Urdu Fin always speaks at one speed.</T>}
            </Col>
            {TOGGLES.map(([k, t, sub], i) => (
              <Row key={k} g={12} style={[{ minHeight: 78, paddingVertical: 8, paddingHorizontal: 14 }, i < TOGGLES.length - 1 && { ...RULE, minHeight: 79 }]}>
                <Col style={{ flex: 1 }}><T s={15} w={600}>{t}</T><T s={12} l={17} c={GREY}>{sub}</T></Col>
                <Switch on={s[k]} label={t} flip={() => change({ [k]: !s[k] })} />
              </Row>
            ))}
          </View>
          {(s.updates || s.news) && <Silent why="Your phone does not let DeepWork send you any. Tap here to turn them on." />}
        </Part>

        <Part t="Call history">
          <View style={CARD}>
            {!calls.length && (data
              ? <Col style={{ minHeight: 76, justifyContent: 'center', paddingHorizontal: 14 }}><T s={14} w={600}>No calls yet</T><T s={12} c={GREY}>Tap Fin below to start one</T></Col>
              : <Col style={{ minHeight: 76, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }}>{error ? <T s={14} l={20} c={GREY} center>{error}</T> : <ActivityIndicator color={RUST} />}</Col>)}
            {shown.map((c, k) => {
              const [bg, ink] = TAGS[c.tag] ?? [SAND, GREY];
              return (
                <Tap key={c.ref} to={`/call/${c.ref}`} label={`${c.title}, ${day(new Date(c.at))}, ${length(c.secs)}`} press={0.99} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingVertical: 8, paddingHorizontal: 14 }, (k < shown.length - 1 || calls.length > FEW) && { ...RULE, minHeight: 77 }]}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: NIGHT }}><Icon d={I.micShort} s={15} w={2.2} c={PEACH} /></View>
                  <Col style={{ flex: 1 }}><T s={14} w={600}>{c.title}</T><T s={12} c={GREY}>{`${cap(day(new Date(c.at)))}, ${length(c.secs)}${c.unsent ? ', not sent yet' : ''}`}</T></Col>
                  <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: bg }}><T s={11} w={700} c={ink}>{c.tag}</T></View>
                </Tap>
              );
            })}
            {calls.length > FEW && <Tap label={all ? 'Show fewer calls' : `Show all ${calls.length} calls`} aria-expanded={all} onPress={() => setAll(!all)} press={0.99} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><T s={14} w={600} c={BRICK}>{all ? 'Show fewer' : `Show all ${calls.length} calls`}</T></Tap>}
          </View>
        </Part>

        <Part t="DeepWork">
          <View style={CARD}>
            {LINKS.map(([t, to, icon, bg, c], k) => (
              <Tap key={t} to={to} label={t} press={0.99} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14 }, k < LINKS.length - 1 && { ...RULE, minHeight: 57 }]}>
                <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><Icon d={icon} s={16} w={2.2} c={c} /></View>
                <T s={15} w={500} style={{ flex: 1 }}>{t}</T><Chevron />
              </Tap>
            ))}
          </View>
        </Part>

        <Data kept={me.recordings_kept} />
        <Tap label="Sign out" onPress={() => void leave()} disabled={leaving} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, opacity: leaving ? 0.6 : 1 }}><T s={15} w={600} c={BRICK}>{leaving ? 'Signing out' : 'Sign out'}</T></Tap>
      </Scroll>
      {edit && <Edit close={() => setEdit(false)} />}
    </Screen>
  );
}

const Chevron = () => <Icon d={I.next} s={16} w={2.4} c="#9C9A92" />;

function Part({ t, children }: { t: string; children: ReactNode }) {
  return <Col g={8}><T s={13} w={600} c={GREY} role="heading" style={{ marginHorizontal: 4 }}>{t}</T>{children}</Col>;
}

/** A question before something is gone for good. */
function Sure({ text, yes, no, busy, go, stay }: { text: string; yes: string; no: string; busy: boolean; go: () => void; stay: () => void }) {
  return (
    <A role="alert" style={[{ gap: 10, padding: 14, backgroundColor: BLUSH }, run(rise(8), 300)]}>
      <T s={14} l={20}>{text}</T>
      <Row g={8}>
        <Button t={yes} onPress={go} busy={busy} h={44} r={12} s={14} w={600} bg={RUST} c={WHITE} style={{ flex: 1, paddingHorizontal: 6 }} />
        <Button t={no} onPress={stay} off={busy} h={44} r={12} s={14} w={600} bg={WHITE} c={INK} line={RIM} style={{ flex: 1, paddingHorizontal: 6 }} />
      </Row>
    </A>
  );
}

function Data({ kept }: { kept: number }) {
  const [step, setStep] = useState<'' | 'ask' | 'busy' | 'gone'>(''), [making, setMaking] = useState(false), [wrong, setWrong] = useState('');
  const gone = step === 'gone' && !kept;
  const download = async () => {
    setMaking(true); setWrong('');
    try { await shareText('deepwork-my-data.txt', asText(await app<Record<string, unknown>>('GET', '/me/export'))); } catch (e) { setWrong(problem(e)); } finally { setMaking(false); }
  };
  const wipe = async () => {
    setStep('busy'); setWrong('');
    try { await deleteRecordings(); setStep('gone'); stale('/calls'); } catch (e) { setStep('ask'); setWrong(problem(e)); }
  };
  return (
    <Part t="Your data">
      <Note t={wrong} />
      <View style={CARD}>
        <Tap label="Download my data" onPress={() => void download()} disabled={making} press={0.99} style={{ ...RULE, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14 }}>
          <T s={15} w={500} style={{ flex: 1 }}>{making ? 'Putting it together' : 'Download my data'}</T>{making ? <ActivityIndicator size="small" color={RUST} /> : <Chevron />}
        </Tap>
        {(step === 'ask' || step === 'busy') && !!kept && (
          <Sure text={`Delete ${kept === 1 ? 'your call recording' : `all ${kept} call recordings`}? Your orders and written summaries stay. This cannot be undone.`} yes={kept === 1 ? 'Delete recording' : 'Delete recordings'} no={kept === 1 ? 'Keep it' : 'Keep them'}
            busy={step === 'busy'} go={() => void wipe()} stay={() => setStep('')} />
        )}
        <Tap label={kept ? 'Delete my call recordings' : gone ? 'Recordings deleted' : 'No call recordings are kept'} disabled={!kept} onPress={() => setStep('ask')} press={0.99} style={{ minHeight: 56, justifyContent: 'center', paddingHorizontal: 14 }}>
          <T s={15} w={500} c={kept ? BRICK : GREY}>{kept ? 'Delete my call recordings' : gone ? 'Recordings deleted' : 'No call recordings are kept'}</T>
        </Tap>
      </View>
    </Part>
  );
}

function Edit({ close }: { close: () => void }) {
  const me = useMe();
  const [name, setName] = useState(me.name), [business, setBusiness] = useState(me.business), [phone, setPhone] = useState(me.phone);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [going, setGoing] = useState<'' | 'ask' | 'busy'>('');
  const digits = phone.replace(/\D/g, '').length, same = name.trim() === me.name && business.trim() === me.business && phone.trim() === me.phone;
  const save = async () => {
    if (same) { close(); return; }
    if (!name.trim()) { setWrong('Tell us your name, so Fin knows what to call you.'); return; }
    if (phone.trim() && digits < 10) { setWrong('Enter at least 10 digits, like 0300 1234567, or leave the phone empty.'); return; }
    setBusy(true); setWrong('');
    try { await changeMe({ name: name.trim(), business: business.trim(), phone: phone.trim() }); stale('/home'); close(); } catch (e) { setWrong(problem(e)); setBusy(false); }
  };
  const erase = async () => {
    setGoing('busy'); setWrong('');
    try { endCall(); await deleteAccount(); } catch (e) { setGoing('ask'); setWrong(problem(e)); }
  };
  if (going) return (
    <Sheet label="Delete your account" close={close}>
      <H s={26} l={32}>Delete your account?</H>
      <T s={15} l={23} c={GREY}>Your chats, your recordings and what was said in your calls are deleted, and booked calls are cancelled. The studio keeps your orders, and you can still track them by number on our website. This cannot be undone.</T>
      <Note t={wrong} />
      <Button t="Delete account" onPress={() => void erase()} busy={going === 'busy'} s={15} w={600} bg={RUST} c={WHITE} />
      <Button t="Keep it" onPress={() => { setGoing(''); setWrong(''); }} off={going === 'busy'} s={15} w={600} bg={WHITE} c={INK} line={RIM} />
    </Sheet>
  );
  return (
    <Sheet label="Your details" close={close}>
      <H s={26} l={32}>Your details</H>
      <Labelled t="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoCapitalize="words" maxLength={80} placeholder="Sara Ahmed" />
      <Labelled t="Your business or project" value={business} onChangeText={setBusiness} autoComplete="organization" maxLength={120} placeholder="Bloom Bakery" />
      <Labelled t="Phone, for calls outside the app" value={phone} onChangeText={setPhone} autoComplete="tel" textContentType="telephoneNumber" keyboardType="phone-pad" maxLength={40} placeholder="0300 1234567" />
      <T s={13} l={19} c={GREY}>{`You sign in with ${me.email}.`}</T>
      <Note t={wrong} />
      <Button t="Save" onPress={() => void save()} busy={busy} s={15} w={600} bg={NIGHT} c={CREAM} />
      <Link t="Delete my account" onPress={() => { setGoing('ask'); setWrong(''); }} c={BRICK} s={14} />
    </Sheet>
  );
}

function Labelled({ t, ...rest }: FieldProps & { t: string }) {
  return <Col g={6}><T s={14} w={600}>{t}</T><Field aria-label={t} {...rest} style={{ height: 50, paddingHorizontal: 14, borderWidth: 1, borderColor: RIM, borderRadius: 14, backgroundColor: WHITE }} /></Col>;
}
