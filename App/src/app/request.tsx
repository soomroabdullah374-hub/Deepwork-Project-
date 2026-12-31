import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { GROUPS, ITEMS } from '@/data/project';
import { pick, useServices } from '@/data/services';
import { app, problem } from '@/lib/api';
import { stale } from '@/lib/data';
import { askForPush } from '@/lib/push';
import { refreshMe, useMe } from '@/lib/session';
import { useSite } from '@/lib/site';
import { money, plural } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { AboveKeyboard, useKeyboard } from '@/ui/keyboard';
import { EASE, glide, rise, run, slide, type Frames } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Back, Screen, Scroll, useBack, useEdges, type Scroller } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, H, T } from '@/ui/text';
import { BRICK, CREAM, GREY, INK, LINE, MOSS, NIGHT, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Note } from '@/ui/wait';

const BUDGETS = ['Under $500', '$500 to $2,000', '$2,000 to $5,000', 'Over $5,000', 'Not sure yet'];
const WHENS = [
  ['As soon as you can', 'We start this week if there is room'], ['Within a month', 'Most projects fit here'], ['In two to three months', 'Good for larger builds'], ['No deadline', 'We plan it with you'],
] as const;
const UPDATES = [['app', 'In the app'], ['email', 'Email'], ['whatsapp', 'WhatsApp']] as const;
const HUSH = '#9C9A92', RULE = '#EFEDE6';
const COME = slide(26);
const POP: Frames = { '0%': { transform: [{ scale: 0 }] }, '70%': { transform: [{ scale: 1.15 }] }, '100%': { transform: [{ scale: 1 }] } };
const FIELD = { paddingHorizontal: 14, borderWidth: 1, borderColor: RIM, borderRadius: 14, backgroundColor: WHITE } as const;

export default function StartProject() {
  const { pick: first = '' } = useLocalSearchParams<{ pick?: string }>();
  const me = useMe(), all = useServices(), site = useSite(), leave = useBack(), typing = useKeyboard();
  const edges = useEdges(16, 24), box = useRef<Scroller>(null);
  const [step, setStep] = useState(0);
  const [codes, setCodes] = useState<string[]>(() => first.split(',').filter((c) => ITEMS.some((i) => i.code === c)));
  const [typedName, setBusiness] = useState<string | null>(null), business = typedName ?? me.business, [about, setAbout] = useState('');       // what the account knows, until they type
  const [budget, setBudget] = useState(1), [when, setWhen] = useState(1);
  const [updates, setUpdates] = useState<string[]>(['app']), [typedPhone, setPhone] = useState<string | null>(null), phone = typedPhone ?? me.phone, [touched, setTouched] = useState(false), [unnamed, setUnnamed] = useState(false);
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [sent, setSent] = useState('');

  const chosen = ITEMS.map((i) => ({ ...i, s: pick(all, i.code) })).filter((i) => codes.includes(i.code) && i.s?.av !== 'paused');
  const sum = chosen.reduce((n, i) => n + (i.s?.cents ?? 0) * (i.n ?? 1), 0), quote = chosen.some((i) => i.s?.cents == null);
  const estimate = chosen.length ? [sum ? money(sum) : '', quote ? (sum ? 'quote' : 'Quote') : ''].filter(Boolean).join(' + ') : '$0';
  const badPhone = updates.includes('whatsapp') && phone.replace(/\D/g, '').length < 10;
  const cant = (step === 0 && !chosen.length) || (step === 1 && !business.trim()) || (step === 2 && badPhone);

  const go = (k: number) => { setStep(k); setWrong(''); box.current?.scrollTo({ y: 0, animated: false }); };
  const back = useRef<() => boolean>(() => false);
  useEffect(() => { back.current = () => { if (step > 0 && step < 4) { go(step - 1); return true; } return false; }; });
  useEffect(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => back.current()); return () => b.remove(); }, []);
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  const next = async () => {
    if (cant) { if (step === 1) setUnnamed(true); if (step === 2) setTouched(true); return; }
    if (step < 3) { go(step + 1); return; }
    setBusy(true); setWrong('');
    try {
      const { number } = await app<{ number: string }>('POST', '/requests/project', {
        services: chosen.map((i) => i.code), business: business.trim(), about: about.trim(), budget, when, updates: updates.length ? updates : ['app'], phone: updates.includes('whatsapp') ? phone.trim() : '',
      });
      setSent(number); go(4);
      stale('/orders', '/home');
      void refreshMe();
      setTimeout(() => void askForPush().catch(() => {}), 1500);
    } catch (e) { setWrong(problem(e)); } finally { setBusy(false); }
  };

  const review: [string, string, number][] = [
    ['Services', chosen.map((i) => i.t).join(', ') || 'None yet', 0], ['For', business.trim() || 'Not given', 1], ['Budget', BUDGETS[budget]!, 1], ['When', WHENS[when]![0], 2],
    ['Updates', UPDATES.filter(([k]) => updates.includes(k)).map(([, t]) => t).join(', ') || 'In the app', 2],
  ];
  return (
    <Screen>
      <Col g={12} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Row g={10}>
          {step > 0 && step < 4 ? <Back size={44} label="Back a step" onPress={() => go(step - 1)} /> : <Back label="Close" icon={I.close} onPress={leave} />}
          <T s={16} w={600} role="heading" style={{ flex: 1 }}>Start a project</T>
          <T s={13} c={GREY} style={{ fontVariant: ['tabular-nums'] }}>{step < 4 ? `Step ${step + 1} of 4` : 'Done'}</T>
        </Row>
        <Row g={4} aria-hidden style={{ height: 5 }}>
          {[0, 1, 2, 3].map((k) => <A key={k} style={[{ flex: 1, height: 5, borderRadius: 3, backgroundColor: k <= step ? RUST : LINE }, glide('backgroundColor', 300)]} />)}
        </Row>
      </Col>

      <AboveKeyboard>
        <Scroll ref={box} fields contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: step < 4 ? 20 : edges.bottom }}>
          <A key={step} style={[{ gap: 16 }, run(COME, 350, { ease: EASE })]}>
            {step === 0 && (
              <>
                <H s={30} l={36} ls={-0.02}>What do you need?</H>
                <T s={15} l={22} c={GREY}>Pick one or more. Not sure? Pick the closest and we will sort it out with you.</T>
                {GROUPS.map((g) => (
                  <Col key={g.t} g={8}>
                    <Row g={8}><View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: g.dot }} /><T s={13} w={600} c={GREY}>{g.t}</T></Row>
                    <Row g={8} style={{ flexWrap: 'wrap' }}>
                      {g.items.map((i) => <Chip key={i.code} t={i.t} on={codes.includes(i.code)} off={pick(all, i.code)?.av === 'paused'} onPress={() => setCodes(flip(codes, i.code))} />)}
                    </Row>
                  </Col>
                ))}
              </>
            )}

            {step === 1 && (
              <>
                <H s={30} l={36} ls={-0.02}>Tell us about it</H>
                <Col g={6}>
                  <T s={14} w={600}>Your business or project name</T>
                  <Field value={business} onChangeText={setBusiness} placeholder="Bloom Bakery" aria-label="Your business or project name" autoComplete="organization" maxLength={120} style={{ ...FIELD, height: 50, borderColor: unnamed && cant ? RUST : RIM }} />
                  {unnamed && cant && <T s={12} c={BRICK}>Add a name, a working title is fine</T>}
                </Col>
                <Col g={6}>
                  <T s={14} w={600}>What should it do?</T>
                  <Field value={about} onChangeText={setAbout} multiline placeholder="For example: people order cakes online and pay on delivery" aria-label="What should it do?" maxLength={600} s={15}
                    style={{ ...FIELD, minHeight: 136, maxHeight: 220, paddingVertical: 12, lineHeight: 22, textAlignVertical: 'top' }} />
                  <T s={12} c={GREY} style={{ textAlign: 'right' }}>{`${about.length} of 600`}</T>
                </Col>
                <Tap to="/call" label="Easier to say it? Tell Fin and it fills this in for you" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: NIGHT }}>
                  <Ring size={22} line={15} turn={9000} />
                  <T s={14} l={20} c={CREAM} style={{ flex: 1 }}>Easier to say it? Tell Fin and it fills this in for you.</T>
                </Tap>
                <Part t="Budget">{BUDGETS.map((t, k) => <Chip key={t} t={t} on={budget === k} onPress={() => setBudget(k)} />)}</Part>
              </>
            )}

            {step === 2 && (
              <>
                <H s={30} l={36} ls={-0.02}>When do you need it?</H>
                <Col g={8} role="radiogroup">
                  {WHENS.map(([t, s], k) => (
                    <Tap key={t} role="radio" aria-checked={when === k} label={`${t}. ${s}`} onPress={() => setWhen(k)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: when === k ? INK : LINE, backgroundColor: WHITE }}>
                      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: when === k ? 7 : 2, borderColor: when === k ? RUST : HUSH }} />
                      <Col style={{ flex: 1 }}><T s={15} w={600}>{t}</T><T s={13} c={GREY}>{s}</T></Col>
                    </Tap>
                  ))}
                </Col>
                <Part t="Send me updates by">{UPDATES.map(([k, t]) => <Chip key={k} t={t} on={updates.includes(k)} onPress={() => setUpdates(flip(updates, k))} />)}</Part>
                {updates.includes('whatsapp') && (
                  <A style={[{ gap: 6 }, run(rise(10), 300)]}>
                    <T s={13} c={GREY}>WhatsApp number</T>
                    <Field value={phone} onChangeText={setPhone} onBlur={() => setTouched(!!phone)} placeholder="0300 1234567" aria-label="WhatsApp number" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={40}
                      style={{ ...FIELD, height: 50, borderWidth: 1.5, borderColor: touched && badPhone ? RUST : RIM }} />
                    <T s={12} c={touched && badPhone ? BRICK : GREY}>{touched && badPhone ? 'Enter at least 10 digits, like 0300 1234567' : 'Only used to tell you about this project'}</T>
                  </A>
                )}
              </>
            )}

            {step === 3 && (
              <>
                <H s={30} l={36} ls={-0.02}>Check and send</H>
                <Col style={{ borderRadius: 22, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE, overflow: 'hidden' }}>
                  {review.map(([t, v, at]) => (
                    <Row key={t} g={12} style={{ alignItems: 'flex-start', paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: RULE }}>
                      <T s={13} c={GREY} style={{ width: 84 }}>{t}</T>
                      <T s={15} l={21} w={600} style={{ flex: 1 }}>{v}</T>
                      <Tap label={`Edit ${t.toLowerCase()}`} onPress={() => go(at)} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: LINE, backgroundColor: CREAM }}><T s={12} w={600}>Edit</T></Tap>
                    </Row>
                  ))}
                  <Row g={12} style={{ justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: 14, paddingHorizontal: 16 }}>
                    <T s={13} c={GREY} style={{ flexShrink: 1 }}>Estimate from our price list</T><T f="serif" s={sum && quote ? 22 : 26} w={600} style={{ flexShrink: 0 }}>{estimate}</T>
                  </Row>
                </Col>
                <T s={13} l={19} c={GREY}>Nothing is charged now. The team confirms the scope and price with you first, then you pay half to start.</T>
              </>
            )}

            {step === 4 && (
              <>
                <Col g={12} style={{ alignItems: 'center', paddingVertical: 30, paddingHorizontal: 10 }}>
                  <A style={[{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: MOSS }, run(POP, 500, { ease: EASE })]}><Icon d={I.check} s={32} w={3} c={WHITE} /></A>
                  <H s={30} l={36}>Request sent</H>
                  <View style={{ paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: SAND }}><T f="mono" s={13}>{sent}</T></View>
                  <T s={15} l={23} c={GREY} center>{`${site.owner} will look at it and confirm the scope and price within one working day. You will get a notification here.`}</T>
                </Col>
                <Button t="Track this request" to={`/order/${sent}`} h={54} r={18} w={600} bg={NIGHT} c={CREAM} />
                <Button t="Book a call to talk it through" to={`/callback?about=${sent}`} h={52} r={18} s={15} w={600} bg={WHITE} c={INK} line={RIM} />
              </>
            )}
          </A>
        </Scroll>

        {step < 4 && !typing && (
          <Col g={10} style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: edges.bottom, backgroundColor: WHITE, borderTopWidth: 1, borderTopColor: LINE }}>
            <Note t={wrong} />
            <Row g={10}>
              <Col style={{ flex: 1 }} aria-live="polite">
                <T s={12} c={GREY}>{step === 0 ? `${plural(chosen.length, 'service')} picked` : 'Estimate'}</T>
                <T s={15} w={600}>{step === 0 && !chosen.length ? 'Pick at least one' : estimate}</T>
              </Col>
              <Button t={step === 3 ? 'Send request' : 'Continue'} onPress={() => void next()} busy={busy} h={54} r={18} bg={cant ? LINE : RUST} c={cant ? HUSH : WHITE} idle={cant} style={{ paddingHorizontal: 24 }} />
            </Row>
          </Col>
        )}
      </AboveKeyboard>
    </Screen>
  );
}

function Part({ t, children }: { t: string; children: ReactNode }) {
  return <Col g={8}><T s={14} w={600} style={{ paddingHorizontal: 2 }}>{t}</T><Row g={8} style={{ flexWrap: 'wrap' }}>{children}</Row></Col>;
}

function Chip({ t, on, off = false, onPress }: { t: string; on: boolean; /** not sold right now */ off?: boolean; onPress: () => void }) {
  return (
    <Tap aria-pressed={on} disabled={off} label={off ? `${t}, paused` : t} onPress={onPress} style={{
      minHeight: 42, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderStyle: off ? 'dashed' : 'solid',
      borderColor: on && !off ? INK : RIM, backgroundColor: off ? SAND : on ? INK : WHITE,
    }}>
      <T s={14} w={600} c={off ? HUSH : on ? CREAM : INK}>{t}</T>
    </Tap>
  );
}
