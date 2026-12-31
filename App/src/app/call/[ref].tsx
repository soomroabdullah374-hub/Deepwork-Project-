import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useLocalSearchParams } from 'expo-router';
import { AREAS } from '@/data/services';
import { app, problem } from '@/lib/api';
import { learn, stale, useData } from '@/lib/data';
import { askForPush } from '@/lib/push';
import type { CallSummary, Draft } from '@/lib/types';
import { cap, clock, day, exactly, money } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { AboveKeyboard, useKeyboard } from '@/ui/keyboard';
import { EASE, blink, glide, rise, run, trace } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Back, Screen, Scroll, useEdges, type Scroller } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, H, T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, CREAM, GREY, INK, LINE, MINT, MOSS, NIGHT, PINE, RIM, RUST, SAND, SKY, WHITE } from '@/ui/theme';
import { Failed, Note, Waiting } from '@/ui/wait';

const CARD = { borderRadius: 22, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE, overflow: 'hidden' } as const;
const RULE = '#EFEDE6';
const TICK = { from: { strokeDashoffset: 40 }, to: { strokeDashoffset: 0 } };
const POP = { '0%': { transform: [{ scale: 0 }] }, '70%': { transform: [{ scale: 1.2 }] }, '100%': { transform: [{ scale: 1 }] } };
const Drawn = Animated.createAnimatedComponent(Path);

/** After a call: what Fin wrote down, to check and send to the team. */
export default function Summary() {
  const { ref: param } = useLocalSearchParams<{ ref: string }>();
  const ref = /^c_\w+$/.test(param) ? param : '', path = '/calls/' + ref;
  const edges = useEdges(16, 20), typing = useKeyboard();
  const [opened] = useState(() => Date.now());
  const [every, setEvery] = useState(2500);           // right after a call its summary and recording are still on their way
  const { data: c, error, reload } = useData<CallSummary>(ref ? path : null, { every });
  const ended = c ? new Date(c.at).getTime() + c.secs * 1000 : 0;
  const settled = !!c && !c.live && ((!!c.summary && c.recording) || opened - ended > 60_000);
  if (settled && every) setEvery(0);
  useEffect(() => { const t = setTimeout(() => setEvery(0), 60_000); return () => clearTimeout(t); }, []);

  const top = useRef<Scroller>(null);
  const [now, setNow] = useState(false);              // sent just now
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');

  const send = async () => {
    setBusy(true); setWrong('');
    try {
      const { number } = await app<{ number: string }>('POST', path + '/send');
      if (c) learn(path, { ...c, order: number });
      setNow(true);
      stale('/orders', '/home', '/calls');
      top.current?.scrollTo({ y: 0, animated: true });
      setTimeout(() => void askForPush().catch(() => {}), 1500);
    } catch (e) { setWrong(problem(e)); } finally { setBusy(false); }
  };

  const team = !!c?.lines.length && !c.lines.some((l) => l.who === 'fin');
  return (
    <Screen>
      <Row g={10} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Back label="Back to home" />
        <Col style={{ flex: 1 }}>
          <T s={16} w={600} role="heading">{team ? 'Call with the team' : 'Call with Fin'}</T>
          <T s={12} c={GREY}>{c ? `${cap(day(new Date(c.at)))}, ${clock(new Date(c.at))}, ${exactly(c.secs)}` : ' '}</T>
        </Col>
      </Row>
      {!c ? (error || !ref ? <Failed text={error || 'That call is not on this account.'} again={() => void reload()} /> : <Waiting />) : (
        <AboveKeyboard><Scroll ref={top} fields contentContainerStyle={{ paddingTop: 8, paddingHorizontal: 16, paddingBottom: typing ? 20 : edges.bottom, gap: 14 }}>
          {c.order ? <Sent c={c} now={now} /> : <Intro c={c} />}
          {c.draft && <OrderCard key={String(!!c.order)} c={c} d={c.draft} path={path} />}
          {c.callback && (
            <Tap to={`/callback?id=${Number(c.callback.ref.slice(3))}`} label="Your call back" style={{ ...CARD, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: MINT, alignItems: 'center', justifyContent: 'center' }}><Icon d={I.calendar} s={16} w={2.2} c={PINE} /></View>
              <Col style={{ flex: 1 }}>
                <T s={15} w={600}>{`Call back ${day(new Date(c.callback.slot))} at ${clock(new Date(c.callback.slot))}`}</T>
                <T s={13} c={GREY}>{`${c.callback.ref}, ${c.callback.way === 'app' ? 'your phone rings in the app' : 'a normal phone call'}`}</T>
              </Col>
              <Icon d={I.next} s={16} w={2.4} c="#9C9A92" />
            </Tap>
          )}
          {!!c.draft && !c.order && (
            <Col g={8}>
              <Note t={wrong} />
              <Button t="Send to the team" onPress={() => void send()} busy={busy} h={56} r={18} bg={RUST} c={WHITE} />
              <Button t="Change something with Fin" to={`/call?about=${ref}`} h={50} r={18} s={15} w={600} bg={WHITE} c={INK} line={RIM} />
            </Col>
          )}
          {!!c.lines.length && <Said lines={c.lines} />}
          {!team && <Rate c={c} path={path} />}
          <Recording c={c} path={path} />
        </Scroll></AboveKeyboard>
      )}
    </Screen>
  );
}

/** Fin's own words about the call, until it is an order. */
function Intro({ c }: { c: CallSummary }) {
  const wait = !c.draft && !c.summary;
  return (
    <A style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 18, backgroundColor: BLUSH }, run(rise(12), 500)]}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }}><Ring size={18} line={15} turn={wait ? 1100 : 0} /></View>
      <A style={[{ flex: 1 }, wait && run(blink(0.5), 1600, { ease: 'ease-in-out', loop: true })]}>
        <T s={15} l={22}>{c.draft ? 'Fin noted a new order. Check the details, change anything, then send it to the team.' : c.summary || 'Fin is writing down what you talked about.'}</T>
      </A>
    </A>
  );
}

function Sent({ c, now }: { c: CallSummary; now: boolean }) {
  const [opened] = useState(() => Date.now());
  const news = now || opened - new Date(c.at).getTime() < 86_400_000;
  return (
    <A role="status" style={[{ alignItems: 'center', gap: 8, paddingVertical: 22, paddingHorizontal: 16, borderRadius: 22, backgroundColor: MINT }, run(rise(12), 500)]}>
      <A style={[{ width: 54, height: 54, borderRadius: 27, backgroundColor: MOSS, alignItems: 'center', justifyContent: 'center' }, run(POP, 500, { ease: EASE })]}>
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
          <Drawn d={I.check} stroke={WHITE} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[40]} animatedProps={trace(TICK, 500, { delay: 300 })} />
        </Svg>
      </A>
      <T f="serif" s={24} l={30}>{news ? 'Sent to the team' : 'This call became an order'}</T>
      <T s={14} l={21} c={PINE} center>Order <T f="mono">{c.order}</T>{news ? `. ${c.owner} will confirm the details within one working day.` : ' has everything that happened since.'}</T>
      <Button t="Track this order" to={`/order/${c.order}`} h={44} r={22} s={14} w={600} bg={NIGHT} c={CREAM} style={{ marginTop: 4, paddingHorizontal: 18 }} />
    </A>
  );
}

function OrderCard({ c, d, path }: { c: CallSummary; d: Draft; path: string }) {
  const [edit, setEdit] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(''), [wrong, setWrong] = useState('');
  const area = AREAS[d.area as keyof typeof AREAS];
  const save = async (k: string) => {
    const was = d.rows.find((r) => r.k === k)?.v ?? '', v = text.trim();
    setWrong('');
    if (v === was) { setEdit(''); return; }
    setBusy(k);
    try { learn(path, await app<CallSummary>('PATCH', path, { rows: { [k]: v } })); setEdit(''); } catch (e) { setWrong(problem(e)); } finally { setBusy(''); }
  };
  return (
    <View style={CARD}>
      <Row g={10} style={{ paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: RULE }}>
        <H s={21} style={{ flex: 1 }}>{d.title}</H>
        <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: area?.tint ?? BLUSH }}><T s={11} w={700} c={area?.ink ?? BRICK}>{d.area}</T></View>
      </Row>
      {d.items.length > 1 && (
        <Col g={6} style={{ paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: RULE }}>
          {d.items.map((i, k) => <Row key={k} g={10}><T s={14} style={{ flex: 1 }}>{i.name}</T><T s={14} w={600}>{i.cents === null ? 'Quote' : money(i.cents)}</T></Row>)}
        </Col>
      )}
      {d.rows.map((r) => {
        const on = edit === r.k && !c.order;
        return (
          <Row key={r.k} g={10} style={{ minHeight: 73, paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: RULE }}>
            <T s={13} c={GREY} style={{ width: 92 }}>{r.l}</T>
            {on ? (
              <Field value={text} onChangeText={setText} onSubmitEditing={() => void save(r.k)} autoFocus returnKeyType="done" aria-label={r.l} s={15} maxLength={300}
                style={{ flex: 1, height: 40, paddingHorizontal: 10, borderWidth: 1.5, borderColor: INK, borderRadius: 10, backgroundColor: WHITE }} />
            ) : <T s={15} w={600} c={r.v ? INK : '#9C9A92'} style={{ flex: 1 }}>{r.v || 'Not said yet'}</T>}
            {!c.order && (
              <Tap label={`${on ? 'Save' : 'Edit'} ${r.l.toLowerCase()}`} disabled={!!busy} onPress={() => { if (on) void save(r.k); else { setEdit(r.k); setText(r.v); setWrong(''); } }}
                style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: on ? 0 : 1, borderColor: LINE, backgroundColor: on ? INK : CREAM, opacity: busy === r.k ? 0.5 : 1 }}>
                <T s={13} w={600} c={on ? CREAM : INK}>{on ? 'Done' : r.v ? 'Edit' : 'Add'}</T>
              </Tap>
            )}
          </Row>
        );
      })}
      {!!wrong && <View style={{ padding: 12, borderBottomWidth: 1, borderBottomColor: RULE }}><Note t={wrong} /></View>}
      <Row style={{ alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16 }}>
        <T s={13} c={GREY}>Price</T>
        <Col style={{ alignItems: 'flex-end' }}>
          <T f="serif" s={26} w={600}>{d.cents ? money(d.cents) : 'Quote'}</T>
          <T s={12} c={GREY}>{!d.cents ? `${c.owner} writes to you with the price` : d.quote ? 'Plus a written quote for the rest' : 'Half to start, half on delivery'}</T>
        </Col>
      </Row>
    </View>
  );
}

const SPEAKER = { you: ['You', GREY, RIM], fin: ['Fin', BRICK, CLAY], team: ['Team', '#2F5878', SKY] } as const;

function Said({ lines }: { lines: CallSummary['lines'] }) {
  const [on, setOn] = useState(false);
  return (
    <View style={CARD}>
      <Tap label={`What you said, ${lines.length} lines`} aria-expanded={on} press={1} onPress={() => setOn(!on)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16 }}>
        <T s={15} w={600} style={{ flex: 1 }}>What you said</T>
        <T s={13} c={GREY}>{lines.length === 1 ? '1 line' : `${lines.length} lines`}</T>
        <A style={[{ width: 30, height: 30, borderRadius: 9, backgroundColor: SAND, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: on ? '180deg' : '0deg' }] }, glide('transform', 300)]}><Icon d={I.down} s={14} w={2.6} /></A>
      </Tap>
      {on && (
        <Col g={10} style={{ paddingTop: 4, paddingHorizontal: 16, paddingBottom: 16 }}>
          {lines.map((l, k) => {
            const [who, c, edge] = SPEAKER[l.who];
            return <Col key={k} g={2} style={{ paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: edge }}><T s={11} w={700} c={c}>{who}</T><T s={14} l={21}>{l.t}</T></Col>;
          })}
        </Col>
      )}
    </View>
  );
}

function Rate({ c, path }: { c: CallSummary; path: string }) {
  const [wrong, setWrong] = useState('');
  const n = c.rating ?? 0;
  const rate = async (stars: number) => {
    setWrong('');
    learn(path, { ...c, rating: stars });
    try { await app('POST', path + '/rating', { stars }); } catch (e) { learn(path, c); setWrong(problem(e)); }
  };
  return (
    <Col g={10} style={{ padding: 16, borderRadius: 22, backgroundColor: SAND }}>
      <T s={15} w={600}>{n ? (n >= 4 ? 'Thanks. Glad Fin helped.' : 'Thanks. A person will read this call to see what went wrong.') : 'How was the call with Fin?'}</T>
      <Row g={8} role="radiogroup" aria-label="Rate the call">
        {[1, 2, 3, 4, 5].map((k) => (
          <Tap key={k} role="radio" aria-checked={n === k} label={k === 1 ? '1 star' : `${k} stars`} onPress={() => void rate(k)} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center' }}>
            <Icon d={I.star} c={k <= n ? RUST : '#9C9A92'} fill={k <= n ? CLAY : 'none'} />
          </Tap>
        ))}
      </Row>
      <Note t={wrong} bg={WHITE} />
    </Col>
  );
}

function Recording({ c, path }: { c: CallSummary; path: string }) {
  const [gone, setGone] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState('');
  if (!c.recording && !gone) return null;
  const drop = async () => {
    setBusy(true); setWrong('');
    try { await app('DELETE', path + '/recording'); setGone(true); learn(path, { ...c, recording: false }); stale('/me'); } catch (e) { setWrong(problem(e)); } finally { setBusy(false); }
  };
  return (
    <Col g={8}>
      <Row g={10} style={{ paddingHorizontal: 4 }}>
        <T s={13} l={19} c={GREY} style={{ flex: 1 }}>{gone ? `Recording deleted. The written ${c.draft ? 'order' : 'summary'} above is kept.` : "The recording is kept for 30 days so a person can check Fin's answers."}</T>
        {!gone && (
          <Tap label="Delete recording" disabled={busy} onPress={() => void drop()} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: RIM, backgroundColor: WHITE, opacity: busy ? 0.5 : 1 }}>
            <T s={13} w={600} c={BRICK}>Delete recording</T>
          </Tap>
        )}
      </Row>
      <Note t={wrong} />
    </Col>
  );
}
