import { useCallback } from 'react';
import { Linking, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { known, useData } from '@/lib/data';
import { STEPS, cancelled, noteStep, shade, stepOf, when } from '@/lib/orders';
import { lookingAt } from '@/lib/push';
import type { Order, Orders } from '@/lib/types';
import { firstName, initials, longDate, money } from '@/lib/words';
import { StudioLine } from '@/stage/line';
import { A, Col, Row } from '@/ui/box';
import { Icon, I } from '@/ui/icon';
import { Linked } from '@/ui/linked';
import { run, type Frames } from '@/ui/motion';
import { Pill } from '@/ui/pill';
import { Ring } from '@/ui/ring';
import { Back, Screen, Scroll, useEdges } from '@/ui/screen';
import { Tabs } from '@/ui/tabs';
import { Tap } from '@/ui/tap';
import { T } from '@/ui/text';
import { BLUSH, CREAM, GREY, INK, LINE, MINT, MIST, MOSS, NIGHT, PINE, RUST, SAND, WHITE } from '@/ui/theme';
import { Failed, Waiting } from '@/ui/wait';

const CARD = { borderRadius: 20, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE } as const;

export default function Page() {
  const { number = '' } = useLocalSearchParams<{ number: string }>();
  const path = `/orders/${number}`, edges = useEdges(16);
  const { data, error, reload } = useData<Order>(path, { every: 20_000 });
  const o = data ?? known<Orders>('/orders')?.orders.find((x) => x.number === number);       // the list knows it already
  useFocusEffect(useCallback(() => lookingAt(`/order/${number}`, path), [number, path]));
  return (
    <Screen>
      <Row g={10} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Back label="Back to orders" size={44} />
        <Col style={{ flex: 1 }}><T f="mono" s={12} c={GREY}>{number}</T><T s={16} w={600} role="heading" numberOfLines={2}>{o?.name ?? 'Order'}</T></Col>
        {o && <Pill o={o} />}
      </Row>
      {o ? (
        <Scroll refresh={reload} contentContainerStyle={{ gap: 14, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 20 }}>
          {!o.mine && <View style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: SAND }}><T s={13} l={19} c={GREY}>This order is not on your account, so its payments and files are not shown.</T></View>}
          {cancelled(o) ? <Stopped o={o} /> : <><StudioLine o={o} /><Track o={o} /></>}
          {!!o.files && (
            <Tap role="link" label="Open your files" onPress={() => void Linking.openURL(o.files!).catch(() => {})} style={{ ...CARD, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT }}><Icon d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" s={19} w={2.2} c={PINE} /></View>
              <Col style={{ flex: 1 }}><T s={15} w={600}>{o.step >= 5 ? 'Your files' : 'See the latest version'}</T><T s={13} c={GREY}>Opens in your browser</T></Col>
              <Icon d={I.next} s={16} w={2.4} c="#9C9A92" />
            </Tap>
          )}
          <Lead name={o.coordinator} mine={o.mine} />
          <Tap to={`/call?about=${o.number}`} label="Ask Fin for an update. Fin reads this order out to you" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: NIGHT }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2E2D29' }}><Ring size={20} line={15} /></View>
            <Col style={{ flex: 1 }}><T s={15} w={600} c={CREAM}>Ask Fin for an update</T><T s={13} c={MIST}>Fin reads this order out to you</T></Col>
          </Tap>
          {o.mine && <Payment o={o} />}
        </Scroll>
      ) : error ? <Failed text={error} again={() => void reload()} /> : <Waiting />}
      <Tabs active="orders" over />
    </Screen>
  );
}

const PULSE: Frames = { from: { boxShadow: '0 0 0 0px rgba(181,83,47,0.5)' }, to: { boxShadow: '0 0 0 10px rgba(181,83,47,0)' } };
const GROW: Frames = { from: { transform: [{ scaleY: 0 }] }, to: { transform: [{ scaleY: 1 }] } };

function Track({ o }: { o: Order }) {
  const noted = noteStep(o);
  return (
    <Col style={{ ...CARD, padding: 16, borderRadius: 22 }}>
      {STEPS.map((t, k) => {
        const done = k < stepOf(o) || o.step >= 5, now = k === stepOf(o) && !done, at = when(o, k);
        return (
          <Row key={t} g={12} style={{ alignItems: 'stretch' }}>
            <Col style={{ width: 28, alignItems: 'center' }}>
              <A style={[{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? MOSS : now ? RUST : SAND }, now && run(PULSE, 1600, { ease: 'ease-out', loop: true })]}>
                <Icon d={done ? I.check : now ? 'M12 7v5l3 2' : 'M12 12h.01'} s={12} w={3.4} c={done || now ? WHITE : '#9C9A92'} />
              </A>
              {k < 4 && <A style={[{ flex: 1, width: 2, minHeight: 12, transformOrigin: 'top', backgroundColor: done ? MOSS : LINE }, run(GROW, 500, { delay: k * 120 })]} />}
            </Col>
            <Col g={2} style={{ flex: 1, paddingBottom: 16 }}>
              <T s={15} w={now ? 700 : 600} c={done || now ? INK : GREY}>{t}</T>
              {!!at && <T s={13} c={GREY}>{at}</T>}
              {k === noted && (
                <Col g={2} style={{ marginTop: 6, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: now ? BLUSH : SAND }}><Linked t={o.note!.text} s={14} l={20} selectable /></Col>
              )}
            </Col>
          </Row>
        );
      })}
    </Col>
  );
}

function Stopped({ o }: { o: Order }) {
  return (
    <Col g={6} style={{ ...CARD, padding: 16, borderRadius: 22 }}>
      <T f="serif" s={22} l={27}>This order was cancelled</T>
      <T s={14} l={21} c={GREY}>{`It stopped on ${longDate(new Date(o.updated))}. If that is not right, write to ${firstName(o.coordinator)} or ask Fin.`}</T>
    </Col>
  );
}

/** The person who looks after the order. */
function Lead({ name, mine }: { name: string; mine: boolean }) {
  const av = shade(name);
  return (
    <Row g={12} style={{ ...CARD, padding: 14 }}>
      <View aria-hidden style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: av.bg }}><T s={16} w={700} c={av.c} maxFontSizeMultiplier={1}>{initials(name)}</T></View>
      <Col style={{ flex: 1 }}><T s={15} w={600}>{name}</T><T s={13} c={GREY}>{mine ? 'Leads your project' : 'Leads this project'}</T></Col>
      {mine && <Tap to="/chat" label={`Message ${firstName(name)}`} press={0.94} style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: SAND }}><Icon d={I.chat} s={18} w={2.2} /></Tap>}
    </Row>
  );
}

/** Half at the start, half on delivery. */
function Payment({ o }: { o: Order }) {
  const half = Math.round(o.total / 2), several = o.items.length > 1;
  if (cancelled(o) && !o.paid) return null;
  const rows: [string, string][] = cancelled(o) ? [['Paid so far', money(o.paid)]] : o.quote && !o.total ? [['Price', 'In your written quote']]
    : o.paid_state === 0 ? [['To pay at the start', money(half)], ['Due on delivery', money(o.total - half)]] : [['Paid at the start', money(o.paid)], ['Due on delivery', money(o.left)]];
  return (
    <Col g={8} style={{ ...CARD, padding: 14 }}>
      <T s={15} w={600}>Payment</T>
      {several && (
        <Col g={8} style={{ paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: LINE }}>
          {o.items.map((i) => <Line key={i.name} t={i.name} v={i.cents === null ? 'Quote' : money(i.cents)} />)}
        </Col>
      )}
      {rows.map(([t, v]) => <Line key={t} t={t} v={v} bold />)}
    </Col>
  );
}

const Line = ({ t, v, bold = false }: { t: string; v: string; bold?: boolean }) => (
  <Row g={12} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><T s={14} c={GREY} style={{ flex: 1 }}>{t}</T><T s={14} w={bold ? 600 : 400}>{v}</T></Row>
);
