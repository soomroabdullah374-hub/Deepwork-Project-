import { useEffect, useState } from 'react';
import { Linking, ScrollView, View, useWindowDimensions } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { askPerson, captions, clearCall, endCall, mute, speaker, startCall, stayWithFin, useCall, type Call, type Card, type Line, type Person } from '@/call/engine';
import { chooses } from '@/call/sound';
import { pick, useServices } from '@/data/services';
import { useEvery } from '@/lib/data';
import { changeMe, useMe } from '@/lib/session';
import { useSite } from '@/lib/site';
import type { Lang } from '@/lib/types';
import { firstName, timer } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button, Link } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { EASE, bar, rise, run } from '@/ui/motion';
import { Ring, Ripples } from '@/ui/ring';
import { Back, Screen, useBack, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { CLAY, COAL, CREAM, EDGE, GREY, INK, LEAF, LINE, MIST, NIGHT, PALE, PEACH, RIM, RUST, SKY, WHITE } from '@/ui/theme';

type Topic = 'any' | 'call' | 'order' | 'service';
const TRY: Record<Topic, Record<Lang, string[]>> = {
  any: {
    en: ['I need a website for my bakery', 'How much is a logo?', 'Where is order DW-2026-0042?'],
    ur: ['مجھے اپنی بیکری کے لیے ویب سائٹ چاہیے', 'لوگو کتنے کا ہے؟', 'میرا آرڈر کہاں تک پہنچا؟'],
  },
  call: {
    en: ['I need it a week earlier', 'Add a logo as well', 'I have a different budget'],
    ur: ['مجھے یہ ایک ہفتہ پہلے چاہیے', 'اس کے ساتھ لوگو بھی شامل کر دیں', 'میرا بجٹ بدل گیا ہے'],
  },
  order: {
    en: ['When will it be ready?', 'What happens next?', 'I want to change something'],
    ur: ['یہ کب تک تیار ہو جائے گا؟', 'اب آگے کیا ہوگا؟', 'مجھے اس میں کچھ بدلوانا ہے'],
  },
  service: {
    en: ['What do I get for the price?', 'How long does it take?', 'I would like to order it'],
    ur: ['اس قیمت میں کیا کیا ملے گا؟', 'اس میں کتنا وقت لگے گا؟', 'مجھے یہ آرڈر کرنا ہے'],
  },
};
/** What the call is about: an earlier call (to change its order), an order, or a service. */
const topicOf = (about: string): Topic => (/^c_\d+$/.test(about) ? 'call' : /^DW-\d{4}-\d{4}$/.test(about) ? 'order' : /^[A-Z]{2,3}-\d{3}$/.test(about) ? 'service' : 'any');
const PULSE = { '0%': { transform: [{ scale: 1 }] }, '50%': { transform: [{ scale: 1.07 }] }, '100%': { transform: [{ scale: 1 }] } };
/** A ring of light around the button to press next. */
const glow = (px: number) => ({
  '0%': { boxShadow: '0 0 0 0px rgba(181,83,47,0.6)' }, '70%': { boxShadow: `0 0 0 ${px}px rgba(181,83,47,0)` }, '100%': { boxShadow: '0 0 0 0px rgba(181,83,47,0.6)' },
});
const FILL = { from: { opacity: 0, transform: [{ translateX: -6 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };
const URDU = /[\u0600-\u06FF]/;
const NIL: Card = { fields: [['Service', ''], ['Price', ''], ['Details', ''], ['Live by', '']], n: 0, full: false };

/** What the call looks like right now, in one word. */
function mood(c: Call) {
  if (c.phase === 'off' || c.phase === 'connecting') return c.phase === 'off' ? 'ready' : 'connecting';
  if (c.lost) return 'lost';
  if (c.held) return 'held';
  if (c.person?.state === 'ringing') return 'ringing';
  if (c.talking) return c.talking;
  if (c.muted) return 'muted';
  return c.card?.full && !c.person && c.lines.at(-1)?.who === 'fin' ? 'done' : 'quiet';
}

export default function CallScreen() {
  const c = useCall();
  const { about = '', answer } = useLocalSearchParams<{ about?: string; answer?: string }>();
  const { settings } = useMe();
  const [lang, setLang] = useState<Lang>(settings.lang);
  const edges = useEdges(18, 6);
  const back = useBack();
  const { height } = useWindowDimensions();
  const topic = topicOf(about), service = pick(useServices(), about);
  const title = topic === 'call' ? 'Tell Fin what to change' : topic === 'order' ? 'How your order is doing' : service ? `Ask Fin about ${service.name}` : 'Ask Fin anything, out loud';
  const on = c.phase === 'live' || c.phase === 'over', m = mood(c), talks = m === 'fin' || m === 'you' || m === 'team';
  const who = c.person?.state === 'joined' ? c.person : null;
  const spare = height - edges.top - edges.bottom - (title.length > 28 ? 592 : 558);                                   // what the rest of the screen leaves for the ring
  const room = Math.max(130, Math.min(262, spare)), tries = spare >= 130 ? 3 : spare >= 74 ? 2 : 1;
  const size = Math.min(150, room - 40);
  const start = () => void startCall({ lang, captions: settings.captions, about: topic === 'any' ? undefined : about });
  const name = who ? firstName(who.name) : 'Fin';
  const site = useSite();

  useEffect(() => {
    // a tap on "Amina from DeepWork is calling"
    if (/^c_\d+$/.test(answer ?? '')) void startCall({ lang: settings.lang, captions: settings.captions, answer });
    return clearCall;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const say = {
    ready: site.answering ? 'Fin is online' : 'Fin is taking a break', connecting: 'Connecting', lost: 'Reconnecting', held: 'On hold', ringing: 'Finding a person', fin: 'Fin is speaking', team: `${name} is speaking`,
    you: 'You are speaking', muted: 'You are muted', done: 'Fin has everything', quiet: 'Listening',
  }[m];

  return (
    <Screen dark>
      {on && <Awake />}
      <Row g={10} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 6 }}>
        <Back bg="#2A2925" label="Back to home" onPress={back} />
        <Col style={{ flex: 1, alignItems: 'center' }}>
          <T f="serif" w={600} s={20} c={CREAM}>{c.team && who ? who.name : 'Fin'}</T>
          <T s={12} c={on ? LEAF : PALE}>
            {!on ? (m === 'connecting' ? 'Connecting' : 'Ready when you are') : m === 'lost' ? 'Reconnecting' : m === 'ringing' ? 'Passing you to a person' : who && !c.team ? `${name} joined` : 'In call'}
          </T>
        </Col>
        <Row g={6} role="img" aria-label={m === 'lost' ? 'No connection' : 'Strong connection, HD voice'} style={{ height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: COAL }}>
          <Row g={2} style={{ height: 12, alignItems: 'flex-end' }}>
            {[4, 7, 10, 12].map((h) => <View key={h} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: on && m !== 'lost' ? LEAF : PALE }} />)}
          </Row>
          <T s={11} w={700} c={on && m !== 'lost' ? LEAF : PALE}>HD</T>
        </Row>
      </Row>

      <View style={{ height: room, alignItems: 'center', justifyContent: 'center' }}>
        <Ripples key={m === 'fin' || m === 'team' ? 'fast' : 'slow'} on={talks || m === 'connecting'} count={3} gap={550} size={size * 190 / 150} opacity={0.55}
          color={m === 'you' ? 'rgba(241,180,156,0.5)' : 'rgba(217,119,87,0.5)'} ms={m === 'fin' || m === 'team' ? 1600 : 2200} />
        <A style={m === 'fin' || m === 'team' ? run(PULSE, 900, { ease: 'ease-in-out', loop: true }) : null}>
          <Ring size={size} line={13} color={m === 'you' ? PEACH : m === 'ready' || m === 'fin' || m === 'team' ? CLAY : RUST} turn={m === 'connecting' ? 1100 : m === 'fin' ? 3000 : 12000} draw={[1100, 500, 900]} label={say} />
          {who && (
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <A style={[{ width: size / 2 + 1, height: size / 2 + 1, borderRadius: size, backgroundColor: SKY, alignItems: 'center', justifyContent: 'center' }, run(rise(10), 500)]}>
                <T f="serif" w={600} s={30}>{who.ini}</T>
              </A>
            </View>
          )}
        </A>
      </View>

      <Col g={8} style={{ alignItems: 'center', paddingHorizontal: 24 }}>
        <Row g={8} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: COAL }}>
          <Row g={2} aria-hidden style={{ height: 14 }}>
            {[0, 1, 2, 3, 4].map((k) => (
              <A key={k} style={[{ width: 3, height: 14, borderRadius: 2, backgroundColor: m === 'you' ? PEACH : CREAM, transform: [{ scaleY: 0.25 }] }, talks && run(bar(0.25), 450 + k * 80, { ease: 'ease-in-out', loop: true, delay: k * 50 })]} />
            ))}
          </Row>
          <T s={14} w={600} c={m === 'you' ? PEACH : CREAM}>{say}</T>
        </Row>
        {on ? <Clock since={c.since} /> : <T s={13} c={PALE}>{m === 'connecting' ? 'Connecting securely…' : 'Free call over the internet'}</T>}
      </Col>

      {c.phase === 'off' && (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 12, paddingHorizontal: 18, paddingBottom: edges.bottom }}>
          <H s={28} l={34} c={CREAM} center>{title}</H>
          <Row role="radiogroup" aria-label="Language Fin speaks" style={{ alignSelf: 'center', padding: 4, borderRadius: 14, backgroundColor: COAL }}>
            {([['English', 'en'], ['اردو', 'ur']] as const).map(([t, l]) => (
              <Tap key={l} role="radio" aria-checked={lang === l} label={t} press={1} onPress={() => { setLang(l); if (l !== settings.lang) void changeMe({ settings: { lang: l } }).catch(() => {}); }}
                style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 10, backgroundColor: lang === l ? CREAM : 'transparent' }}>
                <T s={14} w={600} c={lang === l ? NIGHT : MIST}>{t}</T>
              </Tap>
            ))}
          </Row>
          {c.trouble ? <Trouble code={c.trouble.code} text={c.trouble.text} /> : (
            <>
              <T s={12} w={600} c={PALE} style={{ marginTop: 4 }}>Try saying</T>
              <Col g={8}>
                {TRY[topic][lang].slice(0, tries).map((t) => (
                  <Tap key={t} label={t} press={0.94} onPress={start} style={{
                    flexDirection: lang === 'ur' ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: EDGE, backgroundColor: COAL,
                  }}>
                    <Icon d={I.micShort} s={16} w={2.2} c={CLAY} />
                    <T s={15} c={CREAM} style={{ flex: 1, ...(lang === 'ur' ? { writingDirection: 'rtl' } : null) }}>{t}</T>
                  </Tap>
                ))}
              </Col>
            </>
          )}
          <Row g={8} style={{ justifyContent: 'center' }}>
            <Icon d={I.wifi} s={14} w={2.4} c={LEAF} />
            <T s={12} c={PALE}>Free over the internet. Ask for a person any time.</T>
          </Row>
          <A style={[{ borderRadius: 20 }, run(glow(14), 2400, { ease: 'ease-out', loop: true })]}>
            <Button t={c.trouble ? 'Try again' : 'Start talking'} onPress={start} h={60} r={20} s={17} icon={I.mic} is={20} style={{ gap: 10 }} />
          </A>
          <Row g={18} style={{ justifyContent: 'center' }}>
            <Link t="Type instead" to="/chat" s={14} line />
            <Link t="Book a call back" to="/callback" s={14} line />
          </Row>
        </ScrollView>
      )}

      {c.phase === 'connecting' && <Cancel bottom={edges.bottom} />}

      {on && (
        <>
          <Col g={10} aria-live="polite" style={{ flex: 1, minHeight: 0, justifyContent: 'flex-end', paddingVertical: 14, paddingHorizontal: 18, overflow: 'hidden' }}>
            {c.captions ? c.lines.slice(-3).map((l, k, all) => <Caption key={l.key} l={l} last={k === all.length - 1} />) : <T s={13} c={PALE} center>Captions are off</T>}
          </Col>
          {!c.team && <SoFar card={c.card ?? NIL} />}
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingTop: 16, paddingHorizontal: 18, paddingBottom: Math.max(26, edges.bottom) }}>
            <Control icon={c.muted ? I.micOff : I.mic} t={c.muted ? 'Unmute' : 'Mute'} on={c.muted} warn={c.muted} onPress={() => mute(!c.muted)} />
            <Control icon={I.captions} t="Captions" on={c.captions} onPress={() => captions(!c.captions)} />
            <Control icon={I.speaker} t="Speaker" on={c.speaker} off={!chooses} onPress={() => void speaker(!c.speaker)} />
            <Control icon={I.someone} t="Person" on={!!c.person} off={!!c.person || c.team || c.lost} onPress={askPerson} />
            <Control icon={I.hangUp} t="End" label="End call" end ring={m === 'done'} onPress={endCall} />
          </Row>
        </>
      )}

      {on && c.person && !c.team && <Handover key={c.person.state} p={c.person} />}
    </Screen>
  );
}

/** The screen stays on during a call. */
function Awake() {
  useEffect(() => {
    void activateKeepAwakeAsync('call').catch(() => {});
    return () => { void deactivateKeepAwake('call').catch(() => {}); };
  }, []);
  return null;
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEvery(250, () => setNow(Date.now()));
  return <T s={13} c={PALE} role="timer" style={{ fontVariant: ['tabular-nums'] }}>{timer(now - since)}</T>;
}

/** Connecting takes a second. When it does not, there is a way out. */
function Cancel({ bottom }: { bottom: number }) {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 2500); return () => clearTimeout(t); }, []);
  return <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: bottom }}>{late && <A style={run(rise(10), 350)}><Link t="Cancel" onPress={endCall} s={14} /></A>}</View>;
}

function Trouble({ code, text }: { code: string; text: string }) {
  return (
    <A role="alert" style={[{ gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#5A3A2C', backgroundColor: '#332520' }, run(rise(10), 350)]}>
      <T s={14} l={21} c={CREAM}>{text}</T>
      {code === 'mic' && <Button t="Open settings" onPress={() => void Linking.openSettings()} h={40} r={20} s={14} w={600} bg={EDGE} c={CREAM} style={{ alignSelf: 'flex-start' }} />}
    </A>
  );
}

function Caption({ l, last }: { l: Line; last: boolean }) {
  const you = l.who === 'you', urdu = URDU.test(l.text), s = last ? 17 : 14;
  return (
    <A style={[{ gap: 3, alignItems: you ? 'flex-end' : 'flex-start' }, run(rise(10), 350)]}>
      <View style={{ opacity: last ? 1 : 0.55, gap: 3, maxWidth: '92%', alignItems: you ? 'flex-end' : 'flex-start' }}>
        <T s={11} w={700} c={you ? PEACH : CLAY}>{l.by}</T>
        <T s={s} l={Math.round((last ? 25 : 20) * (urdu ? 1.35 : 1))} c={CREAM} f={last && l.who === 'fin' && !urdu ? 'serif' : 'sans'} style={{ textAlign: urdu || you ? 'right' : 'left', ...(urdu ? { writingDirection: 'rtl' } : null) }}>{l.text}</T>
      </View>
    </A>
  );
}

function SoFar({ card }: { card: Card }) {
  const field = ([l, v]: [string, string]) => (
    <Row key={l} g={7} style={{ flex: 1, alignItems: 'flex-start' }}>
      <View style={{ width: 16, height: 16, marginTop: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: v ? LEAF : '#3A3934' }}>{!!v && <Icon d={I.check} s={9} w={4} c={NIGHT} />}</View>
      <Col style={{ flex: 1 }}>
        <T s={11} c={PALE} numberOfLines={1}>{l}</T>
        {v ? <A key={v} style={run(FILL, 400)}><T s={13} w={600} c={CREAM} numberOfLines={1}>{v}</T></A> : <T s={13} w={600} c="#6F6E68" numberOfLines={1}>Listening for it</T>}
      </Col>
    </Row>
  );
  return (
    <Col g={8} style={{ marginHorizontal: 16, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: COAL }}>
      <Row g={8}>
        <T s={13} w={600} c={CREAM} style={{ flex: 1 }}>Order so far</T>
        <View style={{ paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999, backgroundColor: card.full ? LEAF : EDGE }}><T s={11} w={700} c={card.full ? NIGHT : MIST}>{`${card.n} of 4`}</T></View>
      </Row>
      <Col g={6}>
        <Row g={10}>{card.fields.slice(0, 2).map(field)}</Row>
        <Row g={10}>{card.fields.slice(2, 4).map(field)}</Row>
      </Col>
    </Col>
  );
}

function Control({ icon, t, label = t, on = false, warn = false, off = false, end = false, ring = false, onPress }: {
  icon: string; t: string; label?: string; on?: boolean; warn?: boolean; off?: boolean; end?: boolean; ring?: boolean; onPress: () => void;
}) {
  return (
    <Tap label={label} aria-pressed={end ? undefined : on} disabled={off} press={0.94} onPress={onPress} style={{ width: 62, alignItems: 'center', gap: 6, opacity: off ? 0.5 : 1 }}>
      <A style={[{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: end ? RUST : on ? CREAM : EDGE }, ring && run(glow(14), 1600, { ease: 'ease-out', loop: true })]}>
        <Icon d={icon} s={end ? 24 : 22} w={end ? 2.2 : 2.1} c={end ? WHITE : on ? NIGHT : CREAM} />
      </A>
      <T s={11} w={end ? 700 : 600} c={end || warn ? PEACH : '#E6E1D6'}>{t}</T>
    </Tap>
  );
}

/** Somebody from the team is asked to join, and then is there. */
function Handover({ p }: { p: Person }) {
  const [shown, setShown] = useState(() => p.state === 'ringing' || Date.now() - p.from < 6000);
  const [left] = useState(() => Math.max(500, p.until - Date.now())), [done] = useState(() => (p.state === 'joined' ? 100 : Math.min(95, (100 * (Date.now() - p.from)) / Math.max(1, p.until - p.from))));
  const here = p.state === 'joined', first = firstName(p.name);
  useEffect(() => { if (!here) return; const t = setTimeout(() => setShown(false), 7000); return () => clearTimeout(t); }, [here]);
  if (!shown) return null;
  return (
    <A role="status" style={[{ position: 'absolute', left: 16, right: 16, bottom: 120, gap: 10, padding: 16, borderRadius: 20, backgroundColor: CREAM, boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }, run(rise(10), 400, { ease: EASE })]}>
      <T s={15} w={700}>{here ? `${p.name} has joined` : `Passing you to ${first}`}</T>
      <T s={14} l={21} c={GREY}>{here ? `${first} can see everything Fin noted, so you will not need to repeat yourself.` : `${first} will see what you told Fin. This usually takes under a minute.`}</T>
      <View aria-hidden style={{ height: 6, borderRadius: 6, backgroundColor: LINE, overflow: 'hidden' }}>
        <A style={[{ height: 6, borderRadius: 6, backgroundColor: RUST, width: `${done}%` }, !here && run({ from: { width: `${done}%` }, to: { width: '100%' } }, left, { ease: 'linear' })]} />
      </View>
      <Tap label={here ? 'OK' : 'Stay with Fin'} press={0.94} onPress={() => (here ? setShown(false) : stayWithFin())} style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: RIM, backgroundColor: WHITE }}>
        <T s={14} w={600} c={INK}>{here ? 'OK' : 'Stay with Fin'}</T>
      </Tap>
    </A>
  );
}
