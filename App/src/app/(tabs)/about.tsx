import { useRef, useState } from 'react';
import { Linking, ScrollView, View, type ViewStyle } from 'react-native';
import type { Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEvery } from '@/lib/data';
import { clock12, dayList, hourGroups, studioOpen, useSite, zoneCity } from '@/lib/site';
import { cap, initials } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Icon, I } from '@/ui/icon';
import { blink, glide, rise, run } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Back, Screen, Scroll, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, CREAM, GREY, INK, LEAF, LINE, MINT, MIST, NIGHT, PEACH, PINE, SAND, SKY, WHITE } from '@/ui/theme';
import { Note } from '@/ui/wait';

const CARD = { borderRadius: 20, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE, overflow: 'hidden' } as const;
const RULE: ViewStyle = { borderBottomWidth: 1, borderBottomColor: '#EFEDE6' };
const TEAM = [['Usman Raza', 'Coordinator for orders and delivery', CLAY], ['Bilal Rafiq', 'Video and animation lead', '#788C5D'], ['Hira Shah', 'Design lead', '#5E4A7A']] as const;
const FAQ = [
  ['Do you work with clients outside Karachi?', 'Yes. Most projects run fully online, by call, chat and shared links.'],
  ['How do I pay?', 'Bank transfer or card. Half to start, half when you approve the final work.'],
  ['Can I visit the studio?', 'Yes, in Clifton, by appointment. Book a call back first and we will send directions.'],
] as const;
const COME = rise(10);

export default function About() {
  const site = useSite(), edges = useEdges(16), inset = useSafeAreaInsets().top;
  const [, look] = useState(0), [past, setPast] = useState(false), [faq, setFaq] = useState(0), [wrong, setWrong] = useState('');
  const head = useRef(328);
  useEvery(30_000, () => look((n) => n + 1));                   // the team may come in while it is read
  const { open } = studioOpen(site), groups = hourGroups(site.hours);
  const shut = site.hours.flatMap(([on], i) => (on ? [] : [i]));
  const mail = () => void Linking.openURL(`mailto:${site.email}`).then(() => setWrong(''), () => setWrong(`There is no email app on this phone. Write to ${site.email} from any other place.`));
  const ways: [string, string, Href | null, string, string, string][] = [
    ['Talk to Fin', site.answering ? 'In-app call, free' : 'Calls are paused right now', '/call', I.mic, NIGHT, PEACH], ['Chat', 'Answers in seconds', '/chat', I.chat, BLUSH, BRICK],
    ['Book a call back', 'Pick a time that suits you', '/callback', I.calendar, MINT, PINE], ['Email us', site.email, null, I.mail, '#E4EEF7', '#2F5878'],
  ];
  const hours: [string, string, boolean][] = [
    ...groups.map((g): [string, string, boolean] => [cap(dayList(g.days)), `${clock12(g.opens, true)} to ${clock12(g.closes, true)}`, true]),
    ...(shut.length ? [[cap(dayList(shut)), 'Closed', false] as [string, string, boolean]] : []), ['Fin, calls and chat', site.answering ? 'Every day, any hour' : 'Calls are paused', site.answering],
  ];
  return (
    <Screen dark={!past} bg={CREAM}>
      <Scroll onY={(y) => { const p = y > head.current - inset; if (p !== past) setPast(p); }} contentContainerStyle={{ gap: 18, paddingBottom: 26 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: -600, height: 600, backgroundColor: NIGHT }} />
        <Col g={14} onLayout={(e) => { head.current = e.nativeEvent.layout.height; }} style={{ paddingTop: edges.top, paddingHorizontal: 18, paddingBottom: 26, backgroundColor: NIGHT, overflow: 'hidden' }}>
          <View aria-hidden style={{ position: 'absolute', right: -50, top: 24 + edges.top, opacity: 0.18 }}><Ring size={240} line={13} turn={40_000} /></View>
          <Back bg="#2A2925" />
          <H s={32} l={38} ls={-0.02} c={CREAM} style={{ marginTop: 8 }}>One studio in Karachi, for software, AI, data, film and design</H>
          <T s={15} l={23} c={MIST}>{`Fin answers every call and message, day and night.${groups.length ? ` People reply ${dayList(site.hours.flatMap(([on], i) => (on ? [i] : [])))}.` : ''}`}</T>
          <Row g={8} style={{ alignSelf: 'flex-start', height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#2E2D29' }}>
            <A style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: open ? LEAF : CLAY }, run(blink(), 1800, { ease: 'ease-in-out', loop: true })]} />
            <T s={13} w={600} c={open ? '#C9D4B8' : PEACH}>{`Team is ${open ? 'in' : 'away'} now.${!site.answering ? '' : open ? ' Fin is always on.' : ' Fin is answering.'}`}</T>
          </Row>
        </Col>

        <Col g={10} style={{ paddingHorizontal: 16 }}>
          {[ways.slice(0, 2), ways.slice(2)].map((pair, r) => (
            <Row key={r} g={10} style={{ alignItems: 'stretch' }}>
              {pair.map(([t, s, to, icon, bg, c], k) => (
                <A key={t} style={[{ flex: 1 }, run(COME, 500, { delay: (r * 2 + k) * 60 })]}>
                  <Tap to={to ?? undefined} onPress={to ? undefined : mail} role="link" label={`${t}. ${s}`} style={{ flexGrow: 1, gap: 6, padding: 14, minHeight: 124, borderRadius: 20, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
                    <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 4, backgroundColor: bg }}><Icon d={icon} s={20} w={2.1} c={c} /></View>
                    <T s={15} w={600}>{t}</T>
                    <T s={12} l={17} c={GREY}>{s}</T>
                  </Tap>
                </A>
              ))}
            </Row>
          ))}
          <Note t={wrong} />
        </Col>

        <Part t={`Opening hours, ${zoneCity(site.tz)} time`}>
          <View style={CARD}>
            {hours.map(([d, v, on], k) => (
              <Row key={d} g={10} style={[{ minHeight: 52, paddingHorizontal: 14 }, k < hours.length - 1 && { ...RULE, minHeight: 53 }]}>
                <T s={15} style={{ flex: 1 }}>{d}</T><T s={14} w={600} c={on ? INK : GREY}>{v}</T>
              </Row>
            ))}
          </View>
        </Part>

        <Col g={8}>
          <T s={13} w={600} c={GREY} role="heading" style={{ marginHorizontal: 18 }}>The people behind Fin</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 4 }}>
            {([[site.ownerName, 'Project lead, picks up when Fin hands over', SKY], ...TEAM] as const).map(([n, r, bg]) => (
              <Col key={n} g={8} style={{ width: 170, padding: 14, borderRadius: 20, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
                <View aria-hidden style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><T s={14} w={700}>{initials(n)}</T></View>
                <T s={15} w={600}>{n}</T><T s={12} l={17} c={GREY}>{r}</T>
              </Col>
            ))}
          </ScrollView>
        </Col>

        <Part t="Good to know">
          <View style={CARD}>
            {FAQ.map(([q, a], k) => {
              const on = faq === k;
              return (
                <View key={q} style={RULE}>
                  <Tap aria-expanded={on} label={q} onPress={() => setFaq(on ? -1 : k)} press={1} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 14 }}>
                    <T s={15} w={600} style={{ flex: 1 }}>{q}</T>
                    <A style={[{ width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : SAND, transform: [{ rotate: on ? '45deg' : '0deg' }] }, glide('transform', 300)]}><Icon d={I.plus} s={12} w={3} c={on ? CREAM : INK} /></A>
                  </Tap>
                  {on && <A style={run(COME, 300)}><T s={14} l={21} c={GREY} style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{a}</T></A>}
                </View>
              );
            })}
          </View>
        </Part>

        <Col>
          <T s={12} l={18} c={GREY} style={{ paddingHorizontal: 18 }}>Calls with Fin are answered by an automated assistant. Recordings are kept only if you allow it in Account.</T>
          {!!site.web && (
            <Row style={{ paddingHorizontal: 8 }}>
              {(['Privacy', 'Terms'] as const).map((page) => (
                <Tap key={page} role="link" label={`${page}, on our website`} onPress={() => void Linking.openURL(`${site.web}/${page.toLowerCase()}`).catch(() => {})} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 }}>
                  <T s={12} l={18} w={600} c={BRICK} style={{ textDecorationLine: 'underline' }}>{page}</T>
                </Tap>
              ))}
            </Row>
          )}
        </Col>
      </Scroll>
      {inset > 0 && past && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: inset, backgroundColor: CREAM }} />}
    </Screen>
  );
}

function Part({ t, children }: { t: string; children: React.ReactNode }) {
  return <Col g={8} style={{ paddingHorizontal: 16 }}><T s={13} w={600} c={GREY} role="heading" style={{ marginHorizontal: 2 }}>{t}</T>{children}</Col>;
}
