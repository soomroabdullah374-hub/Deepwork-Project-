import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Href } from 'expo-router';
import { pick, useServices, type Service } from '@/data/services';
import { useData, useEvery } from '@/lib/data';
import { headline, next } from '@/lib/orders';
import { useMe } from '@/lib/session';
import type { Home as HomeData, Order, Recent } from '@/lib/types';
import { DAYS, MONTHS, ago, cap, clock, day, firstName, initials, length, money } from '@/lib/words';
import { A, Col, Grow, Row } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { Logo } from '@/ui/logo';
import { EASE, bar, blink, rise, run, spin } from '@/ui/motion';
import { Ring, Ripples } from '@/ui/ring';
import { Screen, Scroll, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, COAL, CREAM, EDGE, GREY, INK, LEAF, LINE, MINT, MIST, MOSS, NIGHT, OAT, PALE, PEACH, PINE, RUST, SAND, SKY, WHITE } from '@/ui/theme';

const SAY = ['"How much is a logo?"', '"Where is my order?"', '"I need a website for my bakery"', '"Call me back tomorrow at 4"'];
const ACTIONS: [string, Href, string, string, string][] = [
  ['Get a price', '/chat', I.dollar, BLUSH, BRICK], ['Start a project', '/request', I.plus, '#E4EEF7', '#2F5878'],
  ['Book a call back', '/callback', I.calendar, MINT, PINE], ['Track an order', '/orders', I.box, '#EFEBF4', '#4E4566'],
];
const SAYING = {
  '0%': { opacity: 0, transform: [{ translateY: 8 }] }, '12%': { opacity: 1, transform: [{ translateY: 0 }] },
  '88%': { opacity: 1, transform: [{ translateY: 0 }] }, '100%': { opacity: 0, transform: [{ translateY: -6 }] },
};
const CARD = { backgroundColor: WHITE, borderWidth: 1, borderColor: LINE } as const;
const come = (delay: number) => run(rise(), 600, { ease: EASE, delay });

export default function Home() {
  const edges = useEdges(16);
  const me = useMe();
  const { data, asking, reload } = useData<HomeData>('/home', { every: 30_000 });
  const services = useServices();
  const [now, setNow] = useState(() => new Date());
  useEvery(30_000, () => setNow(new Date()));
  const h = now.getHours(), who = firstName(me.name || data?.name || '');
  const on = data?.fin.on ?? true;

  return (
    <Screen>
      <Scroll refresh={reload} busy={asking && !data} contentContainerStyle={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 28, gap: 16 }}>
        <Row g={10}>
          <Logo size={20} />
          <Grow />
          <Tap to="/orders?see=updates" label={data?.new ? `Updates, ${data.new} new` : 'Updates'} style={{ ...CARD, width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
            <Icon d={I.bell} s={19} />
            {!!data?.new && <View style={{ position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: RUST, boxShadow: `0 0 0 2px ${WHITE}` }} />}
          </Tap>
          <Tap to="/account" label="Account" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: OAT, alignItems: 'center', justifyContent: 'center' }}>
            {who ? <T f="serif" w={600} s={17}>{who[0]!.toUpperCase()}</T> : <Icon d={I.person} s={19} />}
          </Tap>
        </Row>

        <A style={[{ gap: 2, paddingHorizontal: 2 }, come(0)]}>
          <T s={13} c={GREY}>{`${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`}</T>
          <H s={30} l={36} ls={-0.02}>{(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (who ? `, ${who}` : '')}</H>
        </A>

        <A style={[{ gap: 14, padding: 18, borderRadius: 30, backgroundColor: NIGHT, overflow: 'hidden' }, come(80)]}>
          <View style={{ position: 'absolute', right: -60, top: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: COAL }} />
          <Row g={8}>
            <Row g={7} style={{ height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#2E2D29' }}>
              <A style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: on ? LEAF : PALE }, on && run(blink(), 1800, { ease: 'ease-in-out', loop: true })]} />
              <T s={12} w={600} c={on ? '#C9D4B8' : MIST}>{on ? 'Fin is online' : 'Calls are paused right now'}</T>
            </Row>
            {on && !!data?.fin.reply && <View style={{ height: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#2E2D29' }}><T s={12} c={MIST}>{`Answers in ${Math.max(1, Math.round(data.fin.reply))} s`}</T></View>}
          </Row>
          <Row g={16}>
            <Tap to="/call" label="Start a call with Fin" press={0.95} style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }}>
              <Ripples size={92} color="rgba(217,119,87,0.6)" ms={2400} on={on} />
              <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: '#2A2925', alignItems: 'center', justifyContent: 'center' }}><Ring size={62} line={14} turn={10000} /></View>
            </Tap>
            <Col g={6} style={{ flex: 1 }}>
              <T f="serif" s={27} l={31} c={CREAM}>Tap the ring and talk</T>
              <T s={13} l={19} c={MIST}>Free over the internet. No number to dial, in English or اردو.</T>
            </Col>
          </Row>
          <Saying />
          <Row g={8}>
            <Button t="Start a call" to="/call" h={50} s={15} icon={I.mic} iw={2.5} style={{ flex: 1.4, paddingHorizontal: 0 }} />
            <Button t="Chat" to="/chat" h={50} s={15} w={600} bg={EDGE} c={CREAM} icon={I.chat} iw={2.2} style={{ flex: 1, paddingHorizontal: 0 }} />
          </Row>
        </A>

        <A style={[{ flexDirection: 'row', gap: 6 }, come(160)]}>
          {ACTIONS.map(([t, to, icon, bg, c]) => (
            <Tap key={t} to={to} label={t} style={{ flex: 1, alignItems: 'center', gap: 7, minHeight: 84 }}>
              <View style={{ width: 56, height: 56, borderRadius: 20, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon d={icon} c={c} /></View>
              <T s={12} l={15} w={600} center>{t}</T>
            </Tap>
          ))}
        </A>

        {data?.order && <A style={come(220)}><OrderCard o={data.order} more={data.active - 1} /></A>}

        <Col g={10}>
          <Row style={{ justifyContent: 'space-between', paddingHorizontal: 2 }}>
            <T s={17} w={600} role="heading">Popular right now</T>
            <Tap to="/services" label="All services" style={{ minHeight: 32, justifyContent: 'center' }}><T s={14} w={600} c={RUST} style={{ textDecorationLine: 'underline' }}>{`All ${services.length}`}</T></Tap>
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 4 }}>
            <Popular s={pick(services, 'VID-002')} price={(p) => `${p} a finished minute`}><Timeline /></Popular>
            <Popular s={pick(services, 'AI-001')}><Spark /></Popular>
            <Popular s={pick(services, 'GFX-001')}><Shapes /></Popular>
            <Popular s={pick(services, 'DS-001')}><Bars /></Popular>
          </ScrollView>
        </Col>

        <Tap to="/work" label="See what we have made" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 22, backgroundColor: BLUSH }}>
          <View aria-hidden style={{ width: 56, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {([[CLAY, 8], [NIGHT, 13], [PEACH, 13], [RUST, 8]] as const).map(([c, r]) => <View key={c} style={{ width: 26, height: 26, borderRadius: r, backgroundColor: c }} />)}
          </View>
          <Col style={{ flex: 1 }}>
            <T s={15} w={600}>See what we have made</T>
            <T s={13} c={BRICK}>Nine recent projects, with results</T>
          </Col>
          <Icon d={I.next} s={16} w={2.4} c={BRICK} />
        </Tap>

        {!!data?.recent.length && (
          <Col g={8}>
            <T s={17} w={600} role="heading" style={{ marginHorizontal: 2 }}>Recent with Fin</T>
            {data.recent.map((r) => <RecentRow key={r.kind + r.at} r={r} />)}
          </Col>
        )}
      </Scroll>
    </Screen>
  );
}

function Saying() {
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK((n) => n + 1), 3200); return () => clearInterval(t); }, []);
  return (
    <Row g={10} style={{ minHeight: 48, paddingHorizontal: 14, borderRadius: 16, backgroundColor: COAL }}>
      <Row g={2} aria-hidden style={{ height: 18 }}>
        {[0, 1, 2, 3, 4].map((n) => <A key={n} style={[{ width: 3, height: 18, borderRadius: 2, backgroundColor: CLAY, transform: [{ scaleY: 0.2 }] }, run(bar(), 500 + n * 90, { ease: 'ease-in-out', loop: true, delay: n * 70 })]} />)}
      </Row>
      <T s={12} c={PALE}>Try saying</T>
      <A key={k} style={[{ flex: 1 }, run(SAYING, 3200)]}><T s={14} w={600} c={CREAM} numberOfLines={1}>{SAY[k % SAY.length]}</T></A>
    </Row>
  );
}

const GROW = { from: { width: '0%' }, to: { width: '60%' } };

function OrderCard({ o, more }: { o: Order; more: number }) {
  return (
    <Tap to={`/order/${o.number}`} label={`Open order ${o.number}, ${headline(o)}`} style={{ ...CARD, gap: 12, padding: 16, borderRadius: 24 }}>
      <Row g={8}>
        <T s={12} w={600} c={GREY}>Your order</T>
        <T s={12} f="mono" c={GREY}>{o.number}</T>
        <Grow />
        <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: BLUSH }}><T s={11} w={700} c={BRICK}>{`Step ${Math.min(o.step, 4) + 1} of 5`}</T></View>
      </Row>
      <T f="serif" s={22} l={27}>{headline(o)}</T>
      <Row g={4} aria-hidden style={{ height: 6 }}>
        {[0, 1, 2, 3, 4].map((k) => (
          <View key={k} style={{ flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: k < o.step ? MOSS : LINE }}>
            {k === o.step && <A style={[{ height: 6, width: '60%', borderRadius: 3, backgroundColor: RUST }, run(GROW, 1200, { ease: EASE, delay: 500 })]} />}
          </View>
        ))}
      </Row>
      <Row g={10} style={{ alignItems: 'flex-start', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: SAND }}>
        <View aria-hidden style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: SKY, alignItems: 'center', justifyContent: 'center' }}><T s={10} w={700}>{initials(o.note?.by || o.coordinator)}</T></View>
        <T s={13} l={19} style={{ flex: 1 }}>
          {o.note ? <><T w={600}>{`${firstName(o.note.by)}, ${ago(o.note.at)}: `}</T>{o.note.text}</> : `${firstName(o.coordinator)} looks after your order and writes to you here.`}
        </T>
      </Row>
      <Row g={10} style={{ justifyContent: 'space-between' }}>
        <T s={13} c={GREY}>{next(o)}</T>
        <T s={13} w={600} c={RUST}>{more > 0 ? `Open order, ${more} more` : 'Open order'}</T>
      </Row>
    </Tap>
  );
}

function RecentRow({ r }: { r: Recent }) {
  const [title, sub, to, icon, bg, c]: [string, string, Href, string, string, string] =
    r.kind === 'call' ? [r.title, `Call, ${day(new Date(r.at))}, ${length(r.secs)}`, `/call/${r.ref}`, I.micShort, NIGHT, PEACH]
      : r.kind === 'callback' ? [`Call back booked, ${day(new Date(r.slot))} ${clock(new Date(r.slot))}`, `With ${r.with}${r.title ? `, about ${r.title[0]!.toLowerCase()}${r.title.slice(1)}` : ''}`, `/callback?id=${r.id}`, I.calendar, MINT, PINE]
        : [r.title, `Chat, ${day(new Date(r.at))}`, '/chat', I.chat, SAND, INK];
  return (
    <Tap to={to} label={`${title}. ${sub}`} style={{ ...CARD, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18 }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Icon d={icon} s={16} w={2.2} c={c} /></View>
      <Col style={{ flex: 1 }}>
        <T s={14} w={600} numberOfLines={1}>{cap(title)}</T>
        <T s={12} c={GREY} numberOfLines={1}>{sub}</T>
      </Col>
      <Icon d={I.next} s={16} w={2.4} c="#9C9A92" />
    </Tap>
  );
}

function Popular({ s, price, children }: { s: Service | undefined; price?: (p: string) => string; children: React.ReactNode }) {
  if (!s) return null;
  const p = s.cents === null ? 'Priced after a short call' : price ? price(money(s.cents)) : money(s.cents) + (s.days ? `, ${s.days} days` : '');
  return (
    <Tap to={`/service/${s.code}`} label={`${s.name}, ${p}`} style={{ ...CARD, width: 168, gap: 8, padding: 12, borderRadius: 22 }}>
      <View aria-hidden style={{ height: 84, borderRadius: 15, backgroundColor: ART[s.area] ?? SAND, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>{children}</View>
      <T s={15} l={19} w={600}>{s.name}</T>
      <T s={13} c={GREY}>{p}</T>
    </Tap>
  );
}
const ART: Record<string, string> = { Video: '#FDF0EA', AI: '#E4EEF7', Design: '#EDF1E6', Data: MINT };

const HEAD = { from: { left: '6%' }, to: { left: '94%' } };
const MORPH = {
  '0%': { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomRightRadius: 6, borderBottomLeftRadius: 6, transform: [{ rotate: '0deg' }] },
  '33%': { borderTopLeftRadius: 12, borderTopRightRadius: 12, borderBottomRightRadius: 12, borderBottomLeftRadius: 12, transform: [{ rotate: '120deg' }] },
  '66%': { borderTopLeftRadius: 6, borderTopRightRadius: 12, borderBottomRightRadius: 6, borderBottomLeftRadius: 12, transform: [{ rotate: '240deg' }] },
  '100%': { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomRightRadius: 6, borderBottomLeftRadius: 6, transform: [{ rotate: '0deg' }] },
};

function Timeline() {
  return (
    <View style={{ position: 'absolute', inset: 0 }}>
      <Row g={3} style={{ position: 'absolute', left: 12, right: 12, top: 22, height: 20 }}>
        {([[2, PEACH], [3, CLAY], [1.4, OAT], [2.4, CLAY]] as const).map(([flex, c], k) => <View key={k} style={{ flex, height: 20, borderRadius: 4, backgroundColor: c }} />)}
      </Row>
      <View style={{ position: 'absolute', left: 12, right: 12, bottom: 20, height: 8, borderRadius: 4, overflow: 'hidden' }}>
        <Svg width={300} height={8}><Path d="M0 4H300" stroke="#E2BFAF" strokeWidth={8} strokeDasharray={[3, 3]} /></Svg>
      </View>
      <A style={[{ position: 'absolute', top: 12, bottom: 12, left: '6%', width: 2, backgroundColor: NIGHT }, run(HEAD, 3000, { ease: 'linear', loop: true })]} />
    </View>
  );
}
const Spark = () => <A style={run(spin, 8000, { ease: 'linear', loop: true })}><Svg width={34} height={34} viewBox="0 0 24 24"><Path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" fill="#38668F" /></Svg></A>;
const Shapes = () => <Row g={10}>{([[MOSS, 0], [CLAY, -1200]] as const).map(([c, delay]) => <A key={c} style={[{ width: 24, height: 24, borderRadius: 6, backgroundColor: c }, run(MORPH, 3600, { ease: 'ease-in-out', loop: true, delay })]} />)}</Row>;
const Bars = () => (
  <Row g={5} style={{ height: 84, alignItems: 'flex-end', paddingBottom: 16 }}>
    {([[26, '#788C5D', 0], [40, '#788C5D', -300], [50, CLAY, -600]] as const).map(([h, c, delay]) => <A key={h} style={[{ width: 11, height: h, borderRadius: 3, backgroundColor: c, transformOrigin: 'bottom' }, run(bar(0.3), 1600, { ease: 'ease-in-out', loop: true, delay })]} />)}
  </Row>
);
