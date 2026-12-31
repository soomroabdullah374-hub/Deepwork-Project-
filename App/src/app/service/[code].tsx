import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ADDED, DETAILS, GETS, QUESTIONS, STEPS, YOUTUBE_GETS, YOUTUBE_QUESTIONS, type Detail, type Unit } from '@/data/details';
import { AREAS, pick, useServices, type Service } from '@/data/services';
import { app, problem } from '@/lib/api';
import { stale } from '@/lib/data';
import { askForPush } from '@/lib/push';
import { money } from '@/lib/words';
import { Stage } from '@/stage';
import { A, Col, Row } from '@/ui/box';
import { Button, Link } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { EASE, glide, rise, run } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Screen, Scroll, useEdges } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { CREAM, GREY, INK, LINE, MINT, MOSS, NIGHT, PINE, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Note } from '@/ui/wait';

const CARD = { borderRadius: 22, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE } as const;
const HUSH = '#9C9A92';
const YOUTUBE = 'VID-002', CARE = 'MOR-003', HOURS = 'MOR-004';     // care and hours go on, they are not "ready in" some days
const LENGTHS = [[5, 'Short', 1], [12, 'Standard', 1.125], [20, 'Long', 1], [40, 'Course', 1.02]] as const;
const BUMP = { '0%': { transform: [{ scale: 1 }] }, '40%': { transform: [{ scale: 1.12 }] }, '100%': { transform: [{ scale: 1 }] } };
const IN = rise(10);

export default function Page() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const all = useServices(), s = pick(all, code), d = DETAILS[code];
  return s && d ? <One key={code} s={s} d={d} all={all} /> : <Redirect href="/services" />;
}

/** One service: see it at work, what it costs for this much of it, and ask for it. */
function One({ s, d, all }: { s: Service; d: Detail; all: Service[] }) {
  const edges = useEdges(14, 24), inset = useSafeAreaInsets().top, tight = useWindowDimensions().width < 375;
  const [past, setPast] = useState(false);                          // scrolled beyond the dark part
  const [n, setN] = useState(d.unit?.start ?? 1), [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [sent, setSent] = useState('');

  const extras = ADDED[s.area].map(([code, why]) => ({ x: pick(all, code), why })).filter((e): e is { x: Service; why: string } => !!e.x);
  const plus = extras.filter((e) => added.includes(e.x.code)).reduce((sum, e) => sum + (e.x.cents ?? 0), 0);
  const total = s.cents === null ? null : s.cents * (d.unit ? n : 1) + plus;
  const goesOn = s.code === CARE || s.code === HOURS, off = s.av === 'paused';
  const days = s.days ? s.days + Math.ceil((n - 1) * (d.unit?.more ?? 0)) : null;
  const many = (u: Unit) => `${n} ${n === 1 ? u.one : u.many}`;

  const request = async () => {
    setBusy(true); setWrong('');
    try {
      const { number } = await app<{ number: string }>('POST', '/requests/service', { code: s.code, qty: d.unit ? n : 1, addons: added });
      setSent(number);
      stale('/orders', '/home');
      setTimeout(() => void askForPush().catch(() => {}), 1500);
    } catch (e) { setWrong(problem(e)); } finally { setBusy(false); }
  };

  return (
    <Screen dark={!past} bg={CREAM}>
      <Scroll onY={(y) => { const p = y > edges.top + 286 - inset; if (p !== past) setPast(p); }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: -600, height: 600, backgroundColor: NIGHT }} />
        <Stage s={s} top={edges.top} />
        <Col g={18} style={{ marginTop: -18, paddingTop: 22, paddingHorizontal: 18, paddingBottom: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: CREAM }}>
          <Head s={s} d={d} goesOn={goesOn} />
          {!!d.unit && s.cents !== null && !off && <Amount u={d.unit} each={s.cents} n={n} set={setN} lengths={s.code === YOUTUBE} />}
          {s.cents === null && !off && (
            <Col g={10} style={{ ...CARD, padding: 16 }}>
              <T s={15} w={600}>Priced after a short call</T>
              <T s={14} l={21} c={GREY}>{`Every ${s.name.replace(/[A-Z][a-z]+/g, (w) => w.toLowerCase())} is different. A person scopes it with you first, then you get a fixed quote in writing.`}</T>
              <Button t="Book a scoping call" to={`/callback?about=${s.code}`} h={46} r={14} s={15} w={600} bg={INK} c={CREAM} />
            </Col>
          )}
          <Fit d={d} all={all} />
          <Part t="What you get">
            {(s.code === YOUTUBE ? YOUTUBE_GETS : GETS[s.area]).map((g) => (
              <Row key={g} g={12} style={{ alignItems: 'flex-start' }}>
                <Tick bg={AREAS[s.area].tint} c={AREAS[s.area].ink} />
                <T s={15} l={22} style={{ flex: 1 }}>{g}</T>
              </Row>
            ))}
          </Part>
          {!off && (
            <Part t="Often added with this">
              {extras.map(({ x, why }) => <Extra key={x.code} x={x} why={why} on={added.includes(x.code)} flip={() => setAdded(added.includes(x.code) ? added.filter((k) => k !== x.code) : [...added, x.code])} />)}
            </Part>
          )}
          <Steps s={s} />
          <Questions s={s} />
          <Tap to={`/callback?about=${s.code}`} label="Rather talk to a person? Book a call back" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: MINT }}>
            <Icon d={I.calendar} s={20} w={2.2} c={PINE} />
            <T s={15} w={600} c={PINE} style={{ flex: 1 }}>Rather talk to a person? Book a call back</T>
          </Tap>
        </Col>
      </Scroll>
      {inset > 0 && past && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: inset, backgroundColor: CREAM }} />}

      <Col g={10} style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: edges.bottom, borderTopWidth: 1, borderTopColor: LINE, backgroundColor: WHITE }}>
        <Note t={wrong} />
        <Row g={10}>
          <Tap to={`/call?about=${s.code}`} label="Ask Fin about this service" press={0.94} style={{ width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: NIGHT }}><Ring size={26} line={15} turn={9000} /></Tap>
          <Col style={{ flex: 1 }} aria-live="polite">
            <T f="serif" s={tight && s.cents === null ? 19 : 26} l={tight && s.cents === null ? 23 : 30} w={600} numberOfLines={2} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'] }}>{off ? 'Paused' : total === null ? (plus ? `Quote + ${money(plus)}` : 'Quote') : money(total) + (goesOn ? ' total' : '')}</T>
            <T s={12} c={GREY}>
              {off ? 'Not taking new orders right now' : goesOn && d.unit ? `${many(d.unit)} ${s.code === CARE ? 'of care' : 'with an engineer'}` : days ? `${tight ? 'About' : 'Ready in about'} ${days} working days` : 'We confirm the date with you'}
            </T>
          </Col>
          {off ? <Button t="Ask Fin" to={`/call?about=${s.code}`} h={54} r={18} bg={RUST} c={WHITE} style={{ paddingHorizontal: 22 }} />
            : <Button t={s.cents === null ? 'Ask for a quote' : 'Request'} onPress={() => void request()} busy={busy} h={54} r={18} bg={RUST} c={WHITE} s={tight ? 15 : 16} style={{ paddingHorizontal: tight ? 12 : 22 }} />}
        </Row>
      </Col>

      {!!sent && (
        <Sheet label="Request sent" close={() => setSent('')}>
          <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: MOSS }}><Icon d={I.check} s={22} w={3} c={WHITE} /></View>
          <H s={26} l={32}>Request sent</H>
          <T s={15} l={23} c={GREY}>{`${[s.name, d.unit && many(d.unit), total !== null && money(total)].filter(Boolean).join(', ')}${added.length ? ' with add-ons' : ''}. Order ${sent}. The team will confirm within one working day.`}</T>
          <Button t="Track this order" to={`/order/${sent}`} onPress={() => setSent('')} s={15} w={600} bg={NIGHT} c={CREAM} />
          <Link t="Back to the service" onPress={() => setSent('')} c={RUST} style={{ alignSelf: 'stretch', alignItems: 'center' }} />
        </Sheet>
      )}
    </Screen>
  );
}

function Part({ t, children }: { t: string; children: ReactNode }) {
  return <Col g={10}><T s={17} w={600} role="heading">{t}</T>{children}</Col>;
}

const Tick = ({ bg, c }: { bg: string; c: string }) => <View style={{ width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><Icon d={I.check} s={12} w={3.4} c={c} /></View>;

function Head({ s, d, goesOn }: { s: Service; d: Detail; goesOn: boolean }) {
  const a = AREAS[s.area];
  const facts = [
    ['Price', s.av === 'paused' ? 'Paused' : s.cents === null ? 'Quote' : money(s.cents) + (s.per && '/' + s.per)],
    ['Ready in', goesOn ? 'Ongoing' : s.days ? `~${s.days} days` : 'To agree'], ['Changes', 'Two rounds'],
  ];
  return (
    <A style={[{ gap: 8 }, run(IN, 450, { ease: EASE })]}>
      <Row g={6} style={{ alignSelf: 'flex-start', height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: a.tint }}><Icon d={a.icon} s={13} w={2.4} c={a.ink} /><T s={12} w={700} c={a.ink}>{a.long}</T></Row>
      <H s={30} l={36} ls={-0.02}>{s.name}</H>
      <T s={15} l={23} c={GREY}>{d.lede}</T>
      <Row g={8} style={{ alignItems: 'stretch', marginTop: 4 }}>
        {facts.map(([l, v]) => (
          <Col key={l} g={2} style={{ flex: 1, paddingVertical: 10, paddingLeft: 10, paddingRight: 4, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE }}><T s={11} c={GREY}>{l}</T><T s={15} w={700} numberOfLines={v.includes(' ') ? 2 : 1} adjustsFontSizeToFit>{v}</T></Col>
        ))}
      </Row>
    </A>
  );
}

/** How much of it, for services sold by the piece. */
function Amount({ u, each, n, set, lengths }: { u: Unit; each: number; n: number; set: (n: number) => void; lengths: boolean }) {
  return (
    <Col g={12} style={{ ...CARD, padding: 16 }}>
      <Row style={{ justifyContent: 'space-between' }}><T s={15} w={600}>{u.label}</T><T s={13} c={GREY}>{`${money(each)} each`}</T></Row>
      <Row g={12}>
        <Turn label={`One ${u.one} less`} icon="M5 12h14" off={n <= u.min} go={() => set(Math.max(u.min, n - 1))} />
        <Col aria-live="polite" style={{ flex: 1, alignItems: 'center' }}>
          <A key={n} style={run(BUMP, 350)}><T f="serif" s={42} l={46} w={600} style={{ fontVariant: ['tabular-nums'] }}>{String(n)}</T></A>
          <T s={12} c={GREY}>{n === 1 ? u.one : u.many}</T>
        </Col>
        <Turn label={`One ${u.one} more`} icon={I.plus} off={n >= u.max} go={() => set(Math.min(u.max, n + 1))} />
      </Row>
      {lengths && (
        <Row g={6}>
          {LENGTHS.map(([k, t, flex]) => {
            const on = n === k;
            return (
              <Tap key={t} aria-pressed={on} label={`${t}, ${k} minutes`} onPress={() => set(k)} style={{ flex, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, borderRadius: 12, borderWidth: 1, borderColor: on ? INK : LINE, backgroundColor: on ? INK : CREAM }}>
                <T s={12} w={600} c={on ? CREAM : INK} numberOfLines={1} adjustsFontSizeToFit>{`${t}, ${k}`}</T>
              </Tap>
            );
          })}
        </Row>
      )}
    </Col>
  );
}

/** One more or one less; held down it keeps counting. */
function Turn({ label, icon, off, go }: { label: string; icon: string; off: boolean; go: () => void }) {
  const last = useRef(go), hold = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => { last.current = go; });
  const stop = () => clearInterval(hold.current);
  useEffect(() => { if (off) stop(); return stop; }, [off]);
  return (
    <Tap label={label} disabled={off} press={0.94} onPress={go} delayLongPress={400} onLongPress={() => { stop(); hold.current = setInterval(() => last.current(), 90); }} onPressOut={stop}
      style={{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: RIM, backgroundColor: CREAM, opacity: off ? 0.35 : 1 }}>
      <Icon d={icon} s={18} w={2.6} />
    </Tap>
  );
}

function Fit({ d, all }: { d: Detail; all: Service[] }) {
  const router = useRouter();
  return (
    <Part t="Is it right for you?">
      <Col g={8} style={{ padding: 14, borderRadius: 20, backgroundColor: MINT }}>
        {d.good.map((g) => <Row key={g} g={10} style={{ alignItems: 'flex-start' }}><View style={{ marginTop: 2 }}><Icon d={I.check} s={16} w={3} c={MOSS} /></View><T s={14} l={20} c="#2E3824" style={{ flex: 1 }}>{g}</T></Row>)}
      </Col>
      {d.other.map(([why, code]) => {
        const name = pick(all, code)?.name ?? '';
        return (
          <Tap key={code} role="link" label={`${why}. Try ${name}`} press={0.98} onPress={() => router.replace(`/service/${code}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE }}>
            <Col g={2} style={{ flex: 1 }}><T s={13} c={GREY}>{why}</T><T s={15} w={600}>Try {name}</T></Col>
            <Icon d={I.next} s={16} w={2.4} c={HUSH} />
          </Tap>
        );
      })}
    </Part>
  );
}

function Extra({ x, why, on, flip }: { x: Service; why: string; on: boolean; flip: () => void }) {
  const can = x.cents !== null && x.av !== 'paused';
  return (
    <Tap role="checkbox" aria-checked={on} label={`${x.name}. ${why}`} disabled={!can} press={0.98} onPress={flip}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: on ? INK : LINE, backgroundColor: WHITE }]}>
      <A style={[{ width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 1.5, borderColor: RIM, backgroundColor: on ? RUST : SAND }, glide('backgroundColor', 200)]}>{on && <Icon d={I.check} s={12} w={3.4} c={WHITE} />}</A>
      <Col style={{ flex: 1 }}><T s={15} w={600}>{x.name}</T><T s={13} l={18} c={GREY}>{why}</T></Col>
      <T f="serif" s={16} w={600}>{x.av === 'paused' ? 'Paused' : x.cents === null ? 'Quote' : '+' + money(x.cents)}</T>
    </Tap>
  );
}

function Steps({ s }: { s: Service }) {
  const [open, setOpen] = useState(-1), all = STEPS[s.area];
  return (
    <Part t="How it goes">
      <View>
        {all.map(([title, text, need], k) => {
          const on = k === open;
          return (
            <Row key={title} g={12} style={{ alignItems: 'stretch' }}>
              <Col style={{ alignItems: 'center' }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? AREAS[s.area].color : NIGHT }}><T s={12} w={700} c={on ? WHITE : CREAM}>{String(k + 1)}</T></View>
                {k < all.length - 1 && <View style={{ flex: 1, width: 2, minHeight: 14, backgroundColor: LINE }} />}
              </Col>
              <Col style={{ flex: 1, paddingBottom: 14 }}>
                <Tap aria-expanded={on} label={title} press={1} hitSlop={6} onPress={() => setOpen(on ? -1 : k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 }}>
                  <T s={15} w={600} style={{ flex: 1 }}>{title}</T>
                  <A style={[{ transform: [{ rotate: on ? '180deg' : '0deg' }] }, glide('transform', 300)]}><Icon d={I.down} s={14} w={2.6} c={HUSH} /></A>
                </Tap>
                <T s={13} l={19} c={GREY}>{text}</T>
                {on && <A style={[{ marginTop: 6, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: SAND }, run(IN, 300)]}><T s={13} l={19}><T w={700}>From you: </T>{need}</T></A>}
              </Col>
            </Row>
          );
        })}
      </View>
    </Part>
  );
}

function Questions({ s }: { s: Service }) {
  const [open, setOpen] = useState(-1);
  const all = s.code === YOUTUBE ? YOUTUBE_QUESTIONS : QUESTIONS[s.area];
  return (
    <View>
      <T s={17} w={600} role="heading" style={{ marginBottom: 6 }}>Questions</T>
      {all.map(([q, a], k) => {
        const on = k === open;
        return (
          <View key={q} style={{ borderTopWidth: 1, borderTopColor: LINE }}>
            <Tap aria-expanded={on} label={q} press={1} onPress={() => setOpen(on ? -1 : k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 }}>
              <T s={15} w={600} style={{ flex: 1 }}>{q}</T>
              <A style={[{ width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : SAND, transform: [{ rotate: on ? '45deg' : '0deg' }] }, glide('transform', 300)]}><Icon d={I.plus} s={12} w={3} c={on ? CREAM : INK} /></A>
            </Tap>
            {on && <A style={[{ paddingBottom: 14 }, run(IN, 300)]}><T s={14} l={21} c={GREY}>{a.replace('{10}', money((s.cents ?? 0) * 10))}</T></A>}
          </View>
        );
      })}
    </View>
  );
}
