import { useEffect, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Linking, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useLocalSearchParams } from 'expo-router';
import { pick, useServices } from '@/data/services';
import { app, ApiError, problem } from '@/lib/api';
import { addToCalendar } from '@/lib/calendar';
import { stale, useData } from '@/lib/data';
import { askForPush, pushAllowed } from '@/lib/push';
import { clock12, elsewhere, hoursLine, studioMoment, studioNow, useSite, zoneCity } from '@/lib/site';
import type { Booking, Times } from '@/lib/types';
import { DAYS, MONTHS, clock, day as dayWord, daysAway, plainDate } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button, Link } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { AboveKeyboard, useKeyboard } from '@/ui/keyboard';
import { EASE, rise, run, trace, type Frames } from '@/ui/motion';
import { Back, Screen, Scroll, useBack, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, H, T } from '@/ui/text';
import { BRICK, CREAM, GREY, INK, LEAF, LINE, MINT, MIST, NIGHT, PEACH, PINE, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Failed, Note, Waiting } from '@/ui/wait';

const TOPICS = ['A new project', 'A price', 'My order', 'A change', 'Something else'];
const WAYS = [
  { k: 'app', t: 'In the app', s: 'Your phone rings inside DeepWork. No number needed.', tag: 'Free' },
  { k: 'phone', t: 'A normal phone call', s: 'We call the number you give us.', tag: '' },
] as const;
const HUSH = '#9C9A92', digits = (t: string) => t.replace(/\D/g, '').length;

/** "Today", "Tomorrow", "Friday", "Friday 15 January", by the studio's calendar. */
function dayName(date: string, today: string): string {
  const d = plainDate(date), n = daysAway(d, plainDate(today));
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? DAYS[d.getDay()]! : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export default function CallBack() {
  const { about = '', id } = useLocalSearchParams<{ about?: string; id?: string }>();
  const edges = useEdges(16, 24), site = useSite(), leave = useBack();
  const [keep, setKeep] = useState<Booking | null>(null);                 // the call whose time is being changed
  const [shown, setShown] = useState<Booking | null>(null);               // the call that is booked
  const { data, error, reload } = useData<Times>(keep ? `/callbacks?keep=${keep.id}` : '/callbacks', { every: 60_000 });
  const asked = Number(id), open = shown ?? (keep || !asked ? null : data?.booked.find((b) => b.id === asked)) ?? null;

  const back = keep && !shown ? () => { setShown(keep); setKeep(null); } : leave;
  useEffect(() => {
    if (!keep || shown) return;
    const b = BackHandler.addEventListener('hardwareBackPress', () => { setShown(keep); setKeep(null); return true; });
    return () => b.remove();
  }, [keep, shown]);

  return (
    <Screen>
      <Row g={10} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 6 }}>
        <Back onPress={back} />
        <T s={16} w={600} role="heading" style={{ flex: 1 }}>{keep && !shown ? 'Change the time' : 'Book a call back'}</T>
      </Row>
      {open ? <Booked b={open} by={data?.with ?? site.ownerName} change={() => { setKeep(open); setShown(null); }} />
        : data ? <Form key={keep?.id ?? 0} times={data} keep={keep} about={about} reload={reload} show={setShown} done={(b) => { setShown(b); setKeep(null); }} />
          : error ? <Failed text={error} again={() => void reload()} /> : <Waiting />}
    </Screen>
  );
}

function Form({ times, keep, about, reload, show, done }: { times: Times; keep: Booking | null; about: string; reload: () => Promise<unknown>; show: (b: Booking) => void; done: (b: Booking) => void }) {
  const edges = useEdges(16, 24), typing = useKeyboard(), site = useSite();
  const service = pick(useServices(), about), order = /^DW-\d{4}-\d{4}$/.test(about) ? about : '';
  const today = studioNow(site.tz).date, was = keep && studioNow(site.tz, Date.parse(keep.slot));
  const [date, setDate] = useState(was?.date ?? ''), [time, setTime] = useState(was ? `${String(was.h).padStart(2, '0')}:${String(was.m).padStart(2, '0')}` : '');
  const [way, setWay] = useState<'app' | 'phone'>(keep?.way ?? 'app');
  const [phone, setPhone] = useState(keep?.phone || times.phone), [touched, setTouched] = useState(false);
  const [topic, setTopic] = useState(keep ? (TOPICS.includes(keep.topic) ? keep.topic : TOPICS[4]!) : order ? TOPICS[2]! : service?.cents === null ? TOPICS[1]! : TOPICS[0]!);
  const [note, setNote] = useState(keep?.note ?? (order ? `Order ${order}. ` : service ? `It is about ${service.name}. ` : ''));
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState('');

  const days = times.days, on = days.find((d) => d.date === date) ?? days[0];
  const slot = on?.slots.find((s) => s.t === time && !s.taken), badPhone = way === 'phone' && digits(phone) < 10, ok = !!slot && !badPhone;
  const at = slot && on ? studioMoment(site.tz, on.date, slot.t) : 0, abroad = !!at && elsewhere(site.tz, at);

  const book = async () => {
    setTouched(true); setWrong('');
    if (!ok || !on) return;
    setBusy(true);
    try {
      const b = await app<Booking>('POST', '/callbacks', { date: on.date, time, way, phone: way === 'phone' ? phone.trim() : '', topic, note: note.trim(), ...(keep ? { replaces: keep.id } : null) });
      stale('/callbacks', '/home');
      done(b);
      void reload();
      if (way === 'app') setTimeout(() => void askForPush().catch(() => {}), 1200);
    } catch (e) {
      setWrong(problem(e));
      if (e instanceof ApiError && (e.status === 409 || e.status === 422)) { setTime(''); void reload(); }      // somebody else was faster: show what is free now
    } finally { setBusy(false); }
  };

  const others = times.booked.filter((b) => b.id !== keep?.id);
  return (
    <AboveKeyboard>
      <Scroll fields contentContainerStyle={{ gap: 18, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 16 }}>
        <Col g={6} style={{ paddingHorizontal: 2 }}>
          <H s={30} l={36} ls={-0.02}>{keep ? 'Pick another time.' : 'Pick a time. We call you.'}</H>
          <T s={15} l={22} c={GREY}>{hoursLine(site)}</T>
        </Col>

        {!keep && !!others.length && (
          <Col g={8}>
            {others.map((b) => (
              <Tap key={b.id} onPress={() => show(b)} label={`Your call back ${dayWord(new Date(b.slot))} at ${clock(new Date(b.slot))}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: MINT }}>
                <Icon d={I.calendar} s={20} w={2.2} c={PINE} />
                <Col style={{ flex: 1 }}><T s={15} w={600} c={PINE}>{`Booked, ${dayWord(new Date(b.slot))} at ${clock(new Date(b.slot))}`}</T><T s={13} c={PINE}>{`${b.way === 'app' ? 'In the app' : 'By phone'}${b.topic ? `, about ${b.topic[0]!.toLowerCase()}${b.topic.slice(1)}` : ''}`}</T></Col>
                <Icon d={I.next} s={16} w={2.4} c={PINE} />
              </Tap>
            ))}
          </Col>
        )}

        <Part t="Day">
          {on ? (
            <Scroll horizontal style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 2 }}>
              {days.map((d) => {
                const picked = d === on, x = plainDate(d.date), n = daysAway(x, plainDate(today)), top = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : DAYS[x.getDay()]!.slice(0, 3);
                return (
                  <Tap key={d.date} aria-pressed={picked} label={`${n < 2 ? `${top}, ` : ''}${DAYS[x.getDay()]} ${x.getDate()} ${MONTHS[x.getMonth()]}`} onPress={() => { setDate(d.date); if (d !== on) setTime(''); }}
                    style={{ minWidth: 78, alignItems: 'center', gap: 2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: picked ? NIGHT : LINE, backgroundColor: picked ? NIGHT : WHITE }}>
                    <T s={12} c={picked ? CREAM : INK} style={{ opacity: 0.8 }}>{top}</T>
                    <T f="serif" s={22} l={26} w={600} c={picked ? CREAM : INK}>{String(x.getDate())}</T>
                  </Tap>
                );
              })}
            </Scroll>
          ) : <T s={14} l={21} c={GREY}>There is no free time in the coming weeks. Talk to Fin instead, or write to us.</T>}
        </Part>

        {on && (
          <Part t="Time">
            <Col g={8}>
              {[on.slots.slice(0, 4), on.slots.slice(4, 8)].filter((r) => r.length).map((r, k) => (
                <Row key={k} g={8}>
                  {[0, 1, 2, 3].map((j) => {
                    const s = r[j];
                    if (!s) return <View key={j} style={{ flex: 1 }} />;
                    const picked = s === slot;
                    return (
                      <Tap key={j} disabled={s.taken} aria-pressed={picked} label={`${clock12(s.t, true)}${s.taken ? ', taken' : ''}`} onPress={() => { setDate(on.date); setTime(s.t); setWrong(''); }} style={{
                        flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderStyle: s.taken ? 'dashed' : 'solid',
                        borderColor: s.taken ? RIM : picked ? RUST : LINE, backgroundColor: s.taken ? SAND : picked ? RUST : WHITE,
                      }}>
                        <T s={14} w={600} c={s.taken ? HUSH : picked ? WHITE : INK} style={{ fontVariant: ['tabular-nums'], textDecorationLine: s.taken ? 'line-through' : 'none' }}>{`${Number(s.t.slice(0, 2)) % 12 || 12}${s.t.slice(2)}`}</T>
                      </Tap>
                    );
                  })}
                </Row>
              ))}
            </Col>
          </Part>
        )}

        <Part t="How should we reach you?">
          <Col g={8} role="radiogroup">
            {WAYS.map((w) => (
              <Tap key={w.k} role="radio" aria-checked={way === w.k} label={`${w.t}. ${w.s}`} onPress={() => setWay(w.k)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: way === w.k ? INK : LINE, backgroundColor: WHITE }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: way === w.k ? 7 : 2, borderColor: way === w.k ? RUST : HUSH }} />
                <Col style={{ flex: 1 }}><T s={15} w={600}>{w.t}</T><T s={13} l={18} c={GREY}>{w.s}</T></Col>
                {!!w.tag && <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: MINT }}><T s={11} w={700} c={PINE}>{w.tag}</T></View>}
              </Tap>
            ))}
            {way === 'phone' && (
              <A style={[{ gap: 6 }, run(rise(10), 300)]}>
                <T s={13} c={GREY}>Phone number</T>
                <Field value={phone} onChangeText={setPhone} onBlur={() => setTouched(!!phone)} placeholder="0300 1234567" aria-label="Phone number" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={40}
                  style={{ height: 50, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: touched && badPhone ? RUST : RIM, backgroundColor: WHITE }} />
                <T s={12} c={touched && badPhone ? BRICK : GREY}>{touched && badPhone ? 'Enter at least 10 digits, like 0300 1234567' : 'Only used for this call'}</T>
              </A>
            )}
          </Col>
        </Part>

        <Part t="What is it about?">
          <Row g={8} style={{ flexWrap: 'wrap' }}>
            {TOPICS.map((t) => (
              <Tap key={t} aria-pressed={topic === t} label={t} onPress={() => setTopic(t)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: topic === t ? INK : RIM, backgroundColor: topic === t ? INK : WHITE }}>
                <T s={14} w={600} c={topic === t ? CREAM : INK}>{t}</T>
              </Tap>
            ))}
          </Row>
        </Part>

        <Col g={6}>
          <T s={14} w={600}>Anything we should read first? <T w={400} c={GREY}>Optional</T></T>
          <Field value={note} onChangeText={setNote} multiline aria-label="Anything we should read first? Optional" placeholder="For example: my order number, or a link to a site you like" maxLength={600} s={15}
            style={{ minHeight: 92, maxHeight: 180, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: RIM, borderRadius: 14, backgroundColor: WHITE, lineHeight: 22, textAlignVertical: 'top' }} />
        </Col>
      </Scroll>

      {!typing && (
        <Col g={6} style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: edges.bottom, backgroundColor: WHITE, borderTopWidth: 1, borderTopColor: LINE }}>
          <Note t={wrong} />
          <T s={13} c={GREY} center aria-live="polite">
            {!slot || !on ? 'Pick a free time to continue' : `${dayName(on.date, today)}, ${clock12(slot.t, true)}${abroad ? ` ${zoneCity(site.tz)} time (${clock(new Date(at))} for you)` : ''}, ${way === 'app' ? 'in the app' : 'by phone'}`}
          </T>
          <Button t={keep ? 'Change to this time' : 'Book this call'} onPress={() => void book()} busy={busy} h={56} r={18} bg={ok ? RUST : LINE} c={ok ? WHITE : HUSH} idle={!ok} />
        </Col>
      )}
    </AboveKeyboard>
  );
}

const Part = ({ t, children }: { t: string; children: ReactNode }) => <Col g={8}><T s={14} w={600} style={{ paddingHorizontal: 2 }}>{t}</T>{children}</Col>;

const POP: Frames = { '0%': { transform: [{ scale: 0 }] }, '70%': { transform: [{ scale: 1.15 }] }, '100%': { transform: [{ scale: 1 }] } };
const Drawn = Animated.createAnimatedComponent(Path);

function Booked({ b, by, change }: { b: Booking; by: string; change: () => void }) {
  const edges = useEdges(16, 16), site = useSite();
  const at = Date.parse(b.slot), n = studioNow(site.tz, at), abroad = elsewhere(site.tz, at);
  const [added, setAdded] = useState<'' | 'saved' | 'opened'>(''), [wrong, setWrong] = useState('');
  const save = async () => {
    setWrong('');
    try {
      const r = await addToCalendar({
        title: 'Call with DeepWork', from: new Date(at), for: 30, remind: 15,
        notes: `${by}, or whoever is free, ${b.way === 'app' ? 'calls you in the DeepWork app' : `calls ${b.phone}`}. ${b.topic ? `About: ${b.topic}. ` : ''}${b.ref}`,
      });
      if (r !== 'closed') setAdded(r);
    } catch { setWrong('Your phone did not open its calendar. You can add the call there yourself.'); }
  };
  return (
    <Scroll contentContainerStyle={{ gap: 16, paddingTop: 16, paddingHorizontal: 16, paddingBottom: edges.bottom }}>
      <A style={[{ alignItems: 'center', gap: 10, paddingVertical: 26, paddingHorizontal: 18, borderRadius: 26, backgroundColor: NIGHT }, run(rise(10), 400)]}>
        <A style={[{ width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: LEAF }, run(POP, 500, { ease: EASE })]}>
          <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" aria-hidden>
            <Drawn d="M20 6 9 17l-5-5" stroke={NIGHT} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[40, 40]} strokeDashoffset={0} animatedProps={trace({ from: { strokeDashoffset: 40 }, to: { strokeDashoffset: 0 } }, 500, { delay: 300 })} />
          </Svg>
        </A>
        <H s={28} l={34} c={CREAM}>You are booked</H>
        <T f="serif" s={22} l={30} c={PEACH} center>{`${dayName(n.date, studioNow(site.tz).date)}, ${clock12(`${String(n.h).padStart(2, '0')}:${String(n.m).padStart(2, '0')}`, true)}`}</T>
        {abroad && <T s={14} c={MIST} center>{`${zoneCity(site.tz)} time. For you that is ${dayWord(new Date(at))} at ${clock(new Date(at))}.`}</T>}
        <T s={14} l={21} c={MIST} center>{b.way === 'app' ? 'Keep notifications on. Your phone rings inside the DeepWork app.' : `We will call ${b.phone}.`}</T>
        <View style={{ paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#2E2D29' }}><T f="mono" s={12} c={CREAM}>{b.ref}</T></View>
      </A>
      {b.way === 'app' && <Silent />}
      <Col g={10} style={{ padding: 16, borderRadius: 22, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
        {[['About', b.topic || 'Not given'], ['Reminder', '15 minutes before'], ['With', `${by}, or whoever is free`]].map(([k, v]) => (
          <Row key={k} g={10} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><T c={GREY}>{k}</T><T w={600} style={{ flexShrink: 1, textAlign: 'right' }}>{v}</T></Row>
        ))}
      </Col>
      <Note t={wrong} />
      <Button t={added === 'saved' ? 'Added to your calendar' : added ? 'Opened in your calendar' : 'Add to my calendar'} onPress={() => void save()} s={15} w={600} bg={added ? MINT : NIGHT} c={added ? PINE : CREAM} />
      <Button t="Change the time" onPress={change} h={48} s={15} w={600} bg={WHITE} c={INK} line={RIM} />
      <Link t="Rather talk to Fin now?" to="/call" c={RUST} line />
    </Scroll>
  );
}

/** Notifications are off, so a call could not ring. */
function Silent() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const look = () => void pushAllowed().then((a) => setOff(a === 'no'), () => {});
    look();
    const s = AppState.addEventListener('change', (x) => { if (x === 'active') look(); }), t = setInterval(look, 4000);
    return () => { s.remove(); clearInterval(t); };
  }, []);
  if (!off) return null;
  return (
    <Tap onPress={() => void Linking.openSettings()} label="Notifications are off. Open settings" style={{ gap: 2, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#FBEDE6' }}>
      <T s={15} w={600} c={BRICK}>Notifications are off</T>
      <T s={13} l={19} c={BRICK}>Your phone cannot ring for this call. Tap here to turn them on.</T>
    </Tap>
  );
}
