import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { app, ApiError, problem } from '@/lib/api';
import { known, learn, stale, useData } from '@/lib/data';
import { cancelled, headline, label, latest, over, shade, stepOf } from '@/lib/orders';
import type { Order, Orders as Data, Update } from '@/lib/types';
import { ago, initials } from '@/lib/words';
import { A, Col, Grow, Row } from '@/ui/box';
import { Link } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { unlinked } from '@/ui/linked';
import { EASE, glide, run, slide, spin, type Frames } from '@/ui/motion';
import { Pill } from '@/ui/pill';
import { Screen, Scroll, useEdges, type Scroller } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, H, T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, COAL, CREAM, GREY, INK, LINE, MINT, MOSS, NIGHT, PALE, PEACH, PINE, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Failed, Waiting } from '@/ui/wait';

const CARD = { backgroundColor: WHITE, borderWidth: 1, borderColor: LINE } as const;
const COME = slide(24);
const FEW = 3;      // updates shown until "Show more"

/** The customer's orders, any order by its number, and what changed lately. */
export default function Orders() {
  const edges = useEdges(18), router = useRouter(), up = useIsFocused();
  const { see } = useLocalSearchParams<{ see?: string }>();
  const { data, error, asking, reload } = useData<Data>('/orders', { every: 30_000 });
  const [tab, setTab] = useState(0);
  const box = useRef<Scroller>(null), feedAt = useRef(0);

  const fresh = data?.new ?? 0;
  useEffect(() => {     // they are on this screen now: the dot on the bell goes out
    if (!up || !fresh) return;
    app('POST', '/updates/seen').then(() => { const d = known<Data>('/orders'); if (d) learn('/orders', { ...d, new: 0 }); stale('/home'); }, () => {});
  }, [up, fresh]);

  const toFeed = see === 'updates' && !!data;
  useEffect(() => {     // the bell leads to the updates
    if (!up || !toFeed) return;
    setTab(0);
    const t = setTimeout(() => { box.current?.scrollTo({ y: Math.max(0, feedAt.current - 8), animated: true }); router.setParams({ see: undefined }); }, 350);
    return () => clearTimeout(t);
  }, [up, toFeed, router]);

  const all = data?.orders ?? [], active = all.filter((o) => !over(o)).sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated)), done = all.filter(over);
  const list = tab ? done : active;
  return (
    <Screen>
      <Col g={12} style={{ paddingTop: edges.top, paddingHorizontal: 18, paddingBottom: 10 }}>
        <H s={34} l={40} ls={-0.02}>Orders</H>
        <Row role="tablist" aria-label="Order status" style={{ padding: 4, borderRadius: 14, backgroundColor: SAND }}>
          {[`Active (${active.length})`, `Done (${done.length})`].map((t, k) => (
            <Tap key={k} role="tab" aria-selected={tab === k} label={t} press={1} onPress={() => { setTab(k); box.current?.scrollTo({ y: 0, animated: false }); }}
              style={[{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: tab === k ? WHITE : 'transparent', boxShadow: tab === k ? '0 2px 6px rgba(20,20,19,0.08)' : 'none' }, glide('backgroundColor', 200)]}>
              <T s={14} w={600} c={tab === k ? INK : GREY}>{data ? t : t.replace(/ \(.*/, '')}</T>
            </Tap>
          ))}
        </Row>
      </Col>
      <Scroll ref={box} fields refresh={reload} busy={asking && !!data && !up} contentContainerStyle={{ flexGrow: 1, gap: 12, paddingTop: 4, paddingHorizontal: 18, paddingBottom: 20 }}>
        <Lookup />
        {!data ? (error ? <Failed text={error} again={() => void reload()} /> : <Waiting />) : (
          <>
            {list.map((o, k) => <Card key={o.number} o={o} k={k} />)}
            {!list.length && <Nothing done={!!tab} any={!!all.length} />}
            {!tab && !!data.updates.length && <View onLayout={(e) => { feedAt.current = e.nativeEvent.layout.y; }}><Feed list={data.updates} /></View>}
            <Tap to="/request" label="Start a new project" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 55, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: RIM }}>
              <Icon d={I.plus} s={16} w={2.4} /><T s={15} w={600}>Start a new project</T>
            </Tap>
          </>
        )}
      </Scroll>
    </Screen>
  );
}

function Card({ o, k }: { o: Order; k: number }) {
  const av = shade(o.coordinator), off = cancelled(o);
  return (
    <A style={run(COME, 400, { ease: EASE, delay: Math.min(k, 6) * 70 })}>
      <Tap to={`/order/${o.number}`} label={`${headline(o)}. ${label(o)}. Order ${o.number}`} press={0.98} style={{ ...CARD, gap: 10, padding: 16, borderRadius: 22 }}>
        <Row g={8}><T f="mono" s={12} c={GREY}>{o.number}</T><Grow /><Pill o={o} /></Row>
        <T f="serif" s={21} l={26}>{o.name}</T>
        <Row g={4} aria-hidden style={{ height: 6 }}>
          {[0, 1, 2, 3, 4].map((j) => <View key={j} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: off ? LINE : j < o.step ? MOSS : j === stepOf(o) ? RUST : LINE }} />)}
        </Row>
        <Row g={8}>
          <View aria-hidden style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: av.bg }}><T s={10} w={700} c={av.c} maxFontSizeMultiplier={1}>{initials(o.coordinator)}</T></View>
          <T s={13} c={GREY} style={{ flex: 1 }}>{latest(o)}</T>
          <Icon d={I.next} s={16} w={2.4} c="#9C9A92" />
        </Row>
      </Tap>
    </A>
  );
}

const STAMP: Frames = {
  '0%': { opacity: 0, transform: [{ rotate: '-8deg' }, { scale: 1.8 }] }, '60%': { opacity: 1, transform: [{ rotate: '-8deg' }, { scale: 0.92 }] }, '100%': { opacity: 1, transform: [{ rotate: '-8deg' }, { scale: 1 }] },
};
const HINT = 'It starts with DW and the year, like DW-2026-0042.', MISS = 'No order with that number. Check your confirmation message, or ask Fin.';

/** Any order by its number: one of their own by its last digits too. */
function Lookup() {
  const router = useRouter();
  const [q, setQ] = useState(''), [finding, setFinding] = useState(''), [miss, setMiss] = useState(''), [tries, setTries] = useState(0);
  const find = async () => {
    const k = q.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (finding) return;
    if (!k) { setMiss(MISS); setTries(tries + 1); return; }
    setFinding(k); setMiss('');
    const looking = new Promise((r) => setTimeout(r, 900));       // time to read who is looking for it
    try {
      const o = await app<Order>('GET', `/orders/${encodeURIComponent(k)}`);
      await looking;
      learn(`/orders/${o.number}`, o);
      setQ('');
      router.push(`/order/${o.number}`);
    } catch (e) {
      await looking;
      setMiss(e instanceof ApiError && e.status === 404 ? MISS : problem(e)); setTries(tries + 1);
    } finally { setFinding(''); }
  };
  return (
    <Col g={6} style={{ padding: 14, borderRadius: 20, backgroundColor: NIGHT }}>
      <T s={13} w={600} c={CREAM}>Track any order by its number</T>
      <Row g={8}>
        <Field value={q} onChangeText={(t) => { setQ(t); setMiss(''); }} onSubmitEditing={() => void find()} placeholder="DW-2026-0042" aria-label="Order number" autoCapitalize="characters" autoCorrect={false} autoComplete="off" returnKeyType="search" maxLength={20}
          f="mono" s={15} c={CREAM} style={{ flex: 1, height: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#4A4943', borderRadius: 12, backgroundColor: COAL }} />
        <Tap label="Find" disabled={!!finding} onPress={() => void find()} style={{ height: 46, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12, backgroundColor: CLAY }}><T s={14} w={700} c={NIGHT}>Find</T></Tap>
      </Row>
      {!!finding && (
        <Row g={8}>
          <A style={[{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#4A4943', borderTopColor: CLAY }, run(spin, 700, { ease: 'linear', loop: true })]} />
          <T s={13} c={PEACH} style={{ flex: 1 }}>{`Fin is finding ${finding} on the studio line`}</T>
        </Row>
      )}
      {miss === MISS && (
        <A key={tries} style={[{ alignSelf: 'flex-start', marginTop: 2, marginBottom: 4, marginLeft: 4, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 8, borderWidth: 2.5, borderColor: '#E07766' }, run(STAMP, 500, { ease: EASE })]}>
          <T s={13} w={700} c="#E07766">Not on the line</T>
        </A>
      )}
      <T s={12} c={miss ? PEACH : PALE} aria-live="polite">{miss || HINT}</T>
      {!!miss && <Link t="Ask Fin" to="/call" s={13} line style={{ alignSelf: 'flex-start', minHeight: 36 }} />}
    </Col>
  );
}

const KIND: Record<Update['kind'], [string, string, string]> = {
  note: [I.plus, BLUSH, BRICK], review: ['M23 7l-7 5 7 5zM1 5h15v14H1z', '#FDF0EA', BRICK], payment: [I.check, MINT, PINE], delivered: [I.box, MINT, PINE], status: ['M12 7v5l3 2', SAND, INK],
};

function Feed({ list }: { list: Update[] }) {
  const [all, setAll] = useState(false);
  return (
    <Col g={8}>
      <T s={15} w={600} role="heading" style={{ marginTop: 6, marginHorizontal: 2 }}>Latest updates</T>
      {(all ? list : list.slice(0, FEW)).map((u) => {
        const [icon, bg, c] = KIND[u.kind];
        return (
          <Tap key={u.id} to={`/order/${u.order}`} press={0.98} label={`${unlinked(u.text)}. ${u.name}, ${ago(u.at)}`} style={{ ...CARD, flexDirection: 'row', gap: 12, padding: 12, borderRadius: 16 }}>
            <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><Icon d={icon} s={14} w={2.4} c={c} /></View>
            <Col g={2} style={{ flex: 1 }}><T s={14} l={20} numberOfLines={3}>{unlinked(u.text)}</T><T s={12} c={GREY}>{`${u.name}, ${ago(u.at)}`}</T></Col>
          </Tap>
        );
      })}
      {!all && list.length > FEW && <Link t={`Show ${list.length - FEW} more`} onPress={() => setAll(true)} c={RUST} s={14} />}
    </Col>
  );
}

function Nothing({ done, any }: { done: boolean; any: boolean }) {
  return (
    <Col g={6} style={{ alignItems: 'center', paddingVertical: 26, paddingHorizontal: 16 }}>
      <T s={16} w={600} center>{done ? 'Nothing delivered yet' : any ? 'Nothing on the go right now' : 'No orders yet'}</T>
      <T s={14} l={21} c={GREY} center>{done ? 'Finished orders stay here, with their files.' : 'Start a project or tell Fin what you need. You can follow every step here.'}</T>
    </Col>
  );
}
