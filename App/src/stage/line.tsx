/** The studio line: an order on its way through the five stages, with whatever is at work on it right now. */
import { useState, type ReactNode } from 'react';
import { View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { expected, stepOf } from '@/lib/orders';
import type { Order } from '@/lib/types';
import { shortDate } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Icon, I } from '@/ui/icon';
import { Linked } from '@/ui/linked';
import { EASE, glide, isStill, rise, run, spin, trace, type Frames } from '@/ui/motion';
import { Tap } from '@/ui/tap';
import { T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, CREAM, GREY, INK, LEAF, MINT, MOSS, NIGHT, PEACH, PINE, RUST, SAND, SKY, WHITE } from '@/ui/theme';
import { HUSH } from './parts';

const TRACK = '#E2DCCD', AT = [10, 30, 50, 70, 90];     // where the stages stand, in % of the width
const STAGES = [
  { sign: 'Confirmed', t: 'Order confirmed', d: 'A person checked the scope and the price with you, and the order is saved.', icon: I.check },
  { sign: 'Kick-off', t: 'Kick-off call', d: 'Thirty minutes to agree the details and collect your files.', icon: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z' },
  { sign: 'Making', t: 'Making it', d: 'The team is building your order. You see progress here as it happens.', icon: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z' },
  { sign: 'Review', t: 'Your review', d: 'Check it and ask for changes. Two rounds are included.', icon: I.search },
  { sign: 'Delivered', t: 'Delivered', d: 'Every file is handed over and the final payment is due.', icon: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7' },
];
const SLOW = cubicBezier(0.65, 0, 0.35, 1);

const LED: Frames = { from: { boxShadow: '0 0 0 0px rgba(154,176,125,0.6)' }, to: { boxShadow: '0 0 0 7px rgba(154,176,125,0)' } };
const LAMP: Frames = { '0%': { boxShadow: '0 0 0 0px rgba(217,119,87,0.6)' }, '50%': { boxShadow: '0 0 0 6px rgba(217,119,87,0)' }, '100%': { boxShadow: '0 0 0 0px rgba(217,119,87,0.6)' } };
const ROLL: Frames = { from: { transform: [{ translateX: 0 }] }, to: { transform: [{ translateX: -28 }] } };
const BOB: Frames = { '0%': { transform: [{ translateY: 0 }] }, '50%': { transform: [{ translateY: -2 }] }, '100%': { transform: [{ translateY: 0 }] } };
const PAPER: Frames = {
  '0%': { opacity: 0, transform: [{ translateY: -46 }, { rotate: '-8deg' }] }, '20%': { opacity: 1 },
  '70%': { opacity: 1, transform: [{ translateY: 8 }, { rotate: '0deg' }] }, '100%': { opacity: 0, transform: [{ translateY: 8 }, { rotate: '0deg' }] },
};
const HIGH = { transform: [{ translateY: -20 }] }, LOW = { transform: [{ translateY: 0 }] };
const PRESS: Frames = { '0%': HIGH, '40%': HIGH, '55%': LOW, '70%': LOW, '100%': HIGH };
const UNSEEN = { opacity: 0, transform: [{ scale: 0.4 }, { rotate: '-12deg' }] }, SEEN = { opacity: 1, transform: [{ scale: 1 }, { rotate: '-12deg' }] };
const STAMPED: Frames = { '0%': UNSEEN, '52%': UNSEEN, '62%': SEEN, '100%': SEEN };
const LOOK: Frames = {
  '0%': { transform: [{ translateX: -16 }, { translateY: 0 }, { rotate: '-10deg' }] }, '50%': { transform: [{ translateX: 16 }, { translateY: -5 }, { rotate: '10deg' }] },
  '100%': { transform: [{ translateX: -16 }, { translateY: 0 }, { rotate: '-10deg' }] },
};
const TICK: Frames = { '0%': { transform: [{ scale: 0 }] }, '70%': { transform: [{ scale: 1.25 }] }, '100%': { transform: [{ scale: 1 }] } };
const BACK: Frames = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '-360deg' }] } };
const fly = (dx: number, dy: number, scale: number, turn: number): Frames => ({
  from: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] },
  to: { opacity: 0, transform: [{ translateX: dx }, { translateY: dy }, { scale }, { rotate: `${turn}deg` }] },
});
const SPARKS = [[-22, -30], [14, -36], [28, -14], [-28, -8], [8, -42], [-12, -40]].map(([dx, dy]) => fly(dx!, dy!, 0.3, 0));
const PAPERS = Array.from({ length: 10 }, (_, k) => fly(Math.round(Math.cos(k * 0.63) * 60 - 20), -30 - (k % 3) * 22, 1, 260));

export function StudioLine({ o }: { o: Order }) {
  const done = o.step >= 5, now = stepOf(o);
  const [picked, setPicked] = useState(-1);
  const at = picked < 0 ? now : picked, passed = at < now || done, here = at === now && !done;
  const pct = done ? 100 : Math.round(((now + 0.5) / 5) * 100), [due, day] = expected(o);
  const s = STAGES[at]!;
  const news = here && o.note && Date.parse(o.note.at) + 5000 >= Date.parse(o.at[now] ?? o.note.at) ? o.note.text : '';
  const title = here && o.step <= 0 ? 'Confirming it' : s.t;
  const text = news || (here && o.step <= 0 ? 'A person checks the scope and the price with you within one working day.'
    : done && at === 4 && o.left === 0 ? 'Every file is handed over and everything is paid. Thank you.' : s.d);
  return (
    <Col g={10} style={{ paddingTop: 14, paddingHorizontal: 14, paddingBottom: 12, borderRadius: 24, borderWidth: 1, borderColor: '#E6E0D2', backgroundColor: '#F3EFE6', overflow: 'hidden' }}>
      <Row g={10}>
        <Col style={{ flex: 1 }}><T s={12} c={GREY}>{due}</T><T f="serif" s={24} l={28}>{day}</T></Col>
        <Done pct={pct} />
      </Row>
      <Row g={7}>
        <A style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: done ? MOSS : LEAF }, run(LED, 1400, { ease: 'ease-out', loop: true })]} />
        <T s={12} w={700}>{done ? 'Delivered, line stopped' : `Studio line running, stage ${now + 1} of 5`}</T>
      </Row>
      <View style={{ height: 196 }}>
        <View aria-hidden pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          {STAGES.map((g, k) => <Stage key={g.sign} k={k} o={o} now={k === now && !done} past={k < now || done} on={k === at} />)}
          <View style={{ position: 'absolute', left: '2%', right: '2%', top: 140, height: 4, borderRadius: 3, backgroundColor: TRACK }} />
          <A style={[{ position: 'absolute', left: '2%', top: 140, height: 4, borderRadius: 3, overflow: 'hidden', width: `${AT[now]! - 2}%` }, glide('width', 1200, SLOW)]}><Shade id="run" from={['#788C5D', CLAY]} /></A>
          <View style={{ position: 'absolute', left: '2%', right: '2%', top: 145, height: 13, borderRadius: 8, backgroundColor: '#2A2925', boxShadow: '0 8px 14px rgba(20,20,19,0.16)' }}>
            <View style={{ position: 'absolute', top: 2, bottom: 2, left: 3, right: 3, borderRadius: 6, overflow: 'hidden' }}>
              <A style={[{ position: 'absolute', left: 0, right: -28, top: 0, height: 9 }, !done && run(ROLL, 1200, { ease: 'linear', loop: true })]}>
                <Svg width="100%" height={9}><Path d="M0 4.5H1400" stroke="#3A3934" strokeWidth={9} strokeDasharray={[14, 14]} /></Svg>
              </A>
            </View>
          </View>
          <Parcel now={now} done={done} number={o.number.replace('DW-2', '').replace(/^\d{3}-/, 'DW-')} />
          {done ? <Delivered x={AT[now]!} /> : <Work k={now} x={AT[now]!} />}
        </View>
        <Row role="group" aria-label="Stages on the studio line" style={{ height: 190, alignItems: 'stretch' }}>
          {STAGES.map((g, k) => <Tap key={g.sign} label={`About ${g.t}`} aria-pressed={k === at} press={1} hitSlop={0} onPress={() => setPicked(k)} style={{ flex: 1, borderRadius: 12 }} />)}
        </Row>
      </View>
      <A key={at} aria-live="polite" style={[{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, borderRadius: 18, backgroundColor: WHITE, boxShadow: '0 0 0 1px #EAE6DB' }, run(rise(8), 400, { ease: EASE })]}>
        <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: passed ? MINT : here ? CLAY : SAND }}><Icon d={s.icon} s={18} w={2.2} c={passed ? PINE : here ? NIGHT : HUSH} /></View>
        <Col g={2} style={{ flex: 1 }}>
          <Row g={8}>
            <T s={15} w={700} style={{ flexShrink: 1 }}>{title}</T>
            <View style={{ paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999, backgroundColor: passed ? MINT : here ? BLUSH : SAND }}><T s={10} w={700} c={passed ? PINE : here ? BRICK : GREY}>{passed ? 'Done' : here ? 'Happening now' : 'Coming up'}</T></View>
          </Row>
          <Linked t={text} s={13} l={19} c={GREY} />
        </Col>
      </A>
    </Col>
  );
}

const Shape = Animated.createAnimatedComponent(Circle);
/** The ring that fills up: its line starts at the top. */
function Done({ pct }: { pct: number }) {
  const left = 239 * (1 - pct / 100);
  return (
    <View style={{ width: 56, height: 56 }}>
      <Svg width={56} height={56} viewBox="0 0 90 90" aria-hidden style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={45} cy={45} r={38} fill="none" stroke={TRACK} strokeWidth={9} />
        <Shape key={pct} cx={45} cy={45} r={38} fill="none" stroke={CLAY} strokeWidth={9} strokeLinecap="round" strokeDasharray={[239, 239]} strokeDashoffset={left}
          animatedProps={trace({ from: { strokeDashoffset: 239 }, to: { strokeDashoffset: left } }, 1200, { ease: EASE })} />
      </Svg>
      <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}><T s={13} w={700} maxFontSizeMultiplier={1}>{`${pct}%`}</T></View>
    </View>
  );
}

function Stage({ k, o, now, past, on }: { k: number; o: Order; now: boolean; past: boolean; on: boolean }) {
  const x = `${AT[k]!}%` as const, at = o.at[k], tight = useWindowDimensions().width < 350;
  const time = past ? (at ? shortDate(new Date(at)) : '') : now ? 'Now' : k === stepOf(o) + 1 ? 'Next' : '';
  return (
    <>
      <View style={{ position: 'absolute', left: x, top: 40, width: 3, height: 100, marginLeft: -1, borderRadius: 2, backgroundColor: now ? '#D1C7B5' : TRACK }} />
      <A style={[{
        position: 'absolute', left: x, top: 6, width: 38, height: 34, marginLeft: -19, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
        backgroundColor: now ? CLAY : past ? INK : WHITE, transform: [{ translateY: now ? -3 : 0 }], boxShadow: now ? '0 10px 20px rgba(217,119,87,0.35)' : past ? 'none' : `0 0 0 1.5px ${TRACK}`,
      }, on && !now && { outlineWidth: 2, outlineStyle: 'solid', outlineColor: CLAY, outlineOffset: 2 }, glide(['backgroundColor', 'transform'], 400)]}>
        <Icon d={STAGES[k]!.icon} s={16} w={2.4} c={now ? NIGHT : past ? CREAM : '#B9B7AE'} />
      </A>
      <A style={[{ position: 'absolute', left: x, top: 0, width: 8, height: 8, marginLeft: -4, borderRadius: 4, backgroundColor: now ? CLAY : past ? '#788C5D' : TRACK }, now && run(LAMP, 1400, { ease: 'ease-in-out', loop: true })]} />
      <Col g={1} style={{ position: 'absolute', left: x, top: 164, width: 64, marginLeft: -32, alignItems: 'center' }}>
        <T s={tight ? 9.5 : 11} w={now ? 700 : 600} c={now ? INK : past ? PINE : HUSH} numberOfLines={1} maxFontSizeMultiplier={1}>{STAGES[k]!.sign}</T>
        <T s={10} w={now ? 600 : 400} c={now ? RUST : HUSH} numberOfLines={1} maxFontSizeMultiplier={1}>{time}</T>
      </Col>
    </>
  );
}

function Shade({ id, from: [a, b], down = false }: { id: string; from: [string, string]; down?: boolean }) {
  return (
    <Svg width="100%" height="100%" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs><LinearGradient id={`line-${id}`} x1="0" y1="0" x2={down ? '0' : '1'} y2={down ? '1' : '0'}><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#line-${id})`} />
    </Svg>
  );
}

/** The order itself: a box on the belt, stamped once it is confirmed and tied with a bow when it is delivered. */
function Parcel({ now, done, number }: { now: number; done: boolean; number: string }) {
  const stamp: ViewStyle = { position: 'absolute', right: 3, top: 4, width: 19, height: 19, borderRadius: 9.5, borderWidth: 1.5, borderColor: PINE, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }] };
  return (
    <A style={[{ position: 'absolute', zIndex: 3, left: `${AT[now]!}%`, top: 111, width: 44, height: 34, marginLeft: -22 }, glide('left', 1200, SLOW)]}>
      <A style={[{ width: 44, height: 34 }, run(BOB, 1800, { ease: 'ease-in-out', loop: true })]}>
        <View style={{ position: 'absolute', left: 4, top: -9, width: 44, height: 10, borderRadius: 2, backgroundColor: '#E9BC8C', transformOrigin: 'bottom left', transform: [{ skewX: '-40deg' }] }} />
        <View style={{ position: 'absolute', right: -9, top: -9, width: 10, height: 34, borderRadius: 2, backgroundColor: '#B77E4C', transformOrigin: 'top left', transform: [{ skewY: '-40deg' }] }} />
        <View style={{ position: 'absolute', inset: 0, borderRadius: 3, overflow: 'hidden' }}><Shade id="box" from={['#D9A06B', '#CC9360']} down /></View>
        <View style={{ position: 'absolute', left: 19, top: 0, width: 7, height: 34, backgroundColor: 'rgba(160,92,44,0.35)' }} />
        <View style={{ position: 'absolute', left: 4, bottom: 4, paddingVertical: 1, paddingHorizontal: 3, borderRadius: 2, backgroundColor: CREAM }}><T f="mono" s={6} maxFontSizeMultiplier={1}>{number}</T></View>
        {(now >= 1 || done) && <A style={[stamp, now === 1 && !done && run(STAMPED, 1800, { loop: true })]}><T s={6} w={700} c={PINE} maxFontSizeMultiplier={1}>OK</T></A>}
        {done && (
          <Svg width={40} height={26} viewBox="0 0 40 26" style={{ position: 'absolute', left: 5, top: -21 }}>
            <Path d="M21.05 9.93A7.5 6 -20 0 1 6.95 15.07A7.5 6 -20 0 1 21.05 9.93zM33.05 15.07A7.5 6 20 0 1 18.95 9.93A7.5 6 20 0 1 33.05 15.07z" fill="none" stroke={CLAY} strokeWidth={3} />
          </Svg>
        )}
      </A>
    </A>
  );
}

const COG = 'M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.4 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.9h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z';

/** The tool of each stage: paper coming in, a stamp, gears with sparks, a magnifying glass. */
function Work({ k, x }: { k: number; x: number }) {
  const on = (dx: number, top: number): ViewStyle => ({ position: 'absolute', zIndex: 4, left: `${x}%`, marginLeft: dx, top });
  const by: ReactNode[] = [
    <A key={0} style={[on(-12, 72), { zIndex: 2, width: 24, height: 30, borderRadius: 2, backgroundColor: WHITE, boxShadow: '0 3px 8px rgba(20,20,19,0.15)' }, run(PAPER, 2200, { ease: 'ease-in', loop: true })]}>
      <View style={{ height: 2, width: '70%', marginTop: 6, marginHorizontal: 4, marginBottom: 3, backgroundColor: '#D1CFC5' }} /><View style={{ height: 2, width: '50%', marginHorizontal: 4, backgroundColor: '#D1CFC5' }} />
    </A>,
    <A key={1} style={[on(-18, 100), { width: 36, height: 10, borderRadius: 3, backgroundColor: MOSS }, run(PRESS, 1800, { ease: cubicBezier(0.5, 0, 0.5, 1), loop: true })]}>
      <View style={{ position: 'absolute', left: 15, top: -28, width: 6, height: 30, borderRadius: 3, backgroundColor: GREY }} /><View style={{ position: 'absolute', left: 4, top: -34, width: 28, height: 10, borderRadius: 5, backgroundColor: INK }} />
    </A>,
    <View key={2} style={{ position: 'absolute', zIndex: 4, inset: 0 }}>
      <A style={[on(-44, 70), run(spin, 3000, { ease: 'linear', loop: true })]}><Svg width={30} height={30} viewBox="0 0 24 24"><Path d={COG} fill="#788C5D" /></Svg></A>
      <A style={[on(16, 80), run(BACK, 2200, { ease: 'linear', loop: true })]}><Svg width={24} height={24} viewBox="0 0 24 24"><Path d={COG} fill={LEAF} /></Svg></A>
      {!isStill() && SPARKS.map((f, i) => <A key={i} style={[on(0, 108), { width: 4, height: 4, borderRadius: 2, backgroundColor: i % 2 ? CLAY : PEACH }, run(f, 900, { ease: 'ease-out', loop: true, delay: i * 150 })]} />)}
    </View>,
    <A key={3} style={[on(-18, 70), run(LOOK, 2600, { ease: 'ease-in-out', loop: true })]}>
      <Svg width={36} height={36} viewBox="0 0 24 24"><Circle cx={10} cy={10} r={6.5} fill="rgba(228,238,247,0.75)" stroke="#38668F" strokeWidth={2.2} /><Path d="M15 15l6 6" stroke="#38668F" strokeWidth={2.2} strokeLinecap="round" /></Svg>
    </A>,
  ];
  return by[k];
}

function Delivered({ x }: { x: number }) {
  const on = (dx: number, top: number): ViewStyle => ({ position: 'absolute', zIndex: 4, left: `${x}%`, marginLeft: dx, top });
  return (
    <>
      <A style={[on(18, 96), { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: MOSS, boxShadow: '0 5px 12px rgba(90,107,68,0.4)' }, run(TICK, 500, { ease: EASE, delay: 600 })]}><Icon d={I.check} s={13} w={3.4} c={WHITE} /></A>
      {!isStill() && PAPERS.map((f, k) => <A key={k} style={[on(0, 110), { width: 5, height: 8, borderRadius: 2, backgroundColor: [CLAY, SKY, '#788C5D', PEACH][k % 4] }, run(f, 1600, { ease: EASE, loop: true, delay: 800 + (k % 4) * 400 })]} />)}
    </>
  );
}
