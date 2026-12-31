import { useCallback, useState } from 'react';
import { AccessibilityInfo, FlatList, View, type ListRenderItem } from 'react-native';
import { useFocusEffect, type Href } from 'expo-router';
import { AREAS, pick, useServices } from '@/data/services';
import { app, problem } from '@/lib/api';
import { known, learn, stale, useData, useEvery } from '@/lib/data';
import { askForPush, lookingAt } from '@/lib/push';
import type { Chat, Message } from '@/lib/types';
import { cap, clock, day, firstName } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { AboveKeyboard, useKeyboard } from '@/ui/keyboard';
import { EASE, glide, run, type Frames } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Back, Screen, Scroll, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, T } from '@/ui/text';
import { BRICK, CREAM, GREY, INK, LINE, NIGHT, PEACH, RIM, RUST, SAND, WHITE } from '@/ui/theme';
import { Failed, Waiting } from '@/ui/wait';

const PATH = '/chat';
const COME: Frames = { from: { opacity: 0, transform: [{ translateY: 10 }, { scale: 0.97 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } };
const HOP: Frames = { '0%': { opacity: 0.4, transform: [{ translateY: 0 }] }, '30%': { opacity: 1, transform: [{ translateY: -4 }] }, '60%': { opacity: 0.4, transform: [{ translateY: 0 }] }, '100%': { opacity: 0.4, transform: [{ translateY: 0 }] } };

/** What was typed but is not on the server yet. */
type Pending = { text: string; at: string; after: number; wrong: string };
type Item = { key: string; pill?: string; m?: Omit<Message, 'id'>; old?: boolean; pending?: Pending; typing?: boolean };

/** Typing to Fin. What Fin can't answer goes to the team, whose answers arrive here too. */
export default function Chatting() {
  const edges = useEdges(16, 22), up = useKeyboard();
  const [mine, setMine] = useState<Pending | null>(null);
  const waiting = !!mine && !mine.wrong;
  const { data, error, reload } = useData<Chat>(PATH, { every: waiting ? 0 : 8000 });
  const [older, setOlder] = useState<{ list: Message[]; more: boolean } | null>(null), [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState(''), [used, setUsed] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  useEvery(20_000, () => setNow(Date.now()));
  useFocusEffect(useCallback(() => lookingAt(PATH, PATH), []));

  const newest = data?.messages.at(-1)?.id ?? 0;
  const send = async (words: string) => {
    const text = words.trim();
    if (!text || waiting || !data) return;
    if (words === draft) setDraft('');
    setNow(Date.now());
    const it: Pending = { text, at: new Date().toISOString(), after: newest, wrong: '' };
    setMine(it);
    try {
      const { messages } = await app<{ messages: Message[] }>('POST', PATH, { message: text });
      const have = known<Chat>(PATH) ?? data, ids = new Set(messages.map((m) => m.id));
      learn(PATH, { ...have, messages: [...have.messages.filter((m) => !ids.has(m.id)), ...messages] });
      setMine(null); setNow(Date.now());
      stale('/home');
      const answer = messages.at(-1);
      if (answer) AccessibilityInfo.announceForAccessibility(`Fin: ${answer.text}`);
      if (answer && /passed (it|your chat) to/.test(answer.text)) setTimeout(() => void askForPush().catch(() => {}), 1500);
    } catch (e) { setMine({ ...it, wrong: problem(e) }); }
  };
  const chip = (t: string) => { if (waiting) return; setUsed([...used, t]); void send(t); };

  const more = older ? older.more : !!data?.more;
  const above = async () => {
    const first = older?.list[0] ?? data?.messages[0];
    if (!more || asking || !first) return;
    setAsking(true);
    try {
      const p = await app<Chat>('GET', `${PATH}?before=${first.id}`);
      setOlder({ list: [...p.messages, ...(older?.list ?? [])], more: p.more });
    } catch { /* scrolling up again asks again */ } finally { setAsking(false); }
  };

  const items = data ? lay(data, older?.list ?? [], more, mine, now) : [];
  const row: ListRenderItem<Item> = ({ item }) => (
    item.pill ? <View style={{ alignSelf: 'center', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: SAND }}><T s={12} c={GREY}>{item.pill}</T></View>
      : item.typing ? <Typing /> : <Bubble item={item} now={now} again={() => { if (mine) void send(mine.text); }} />
  );

  return (
    <Screen>
      <Row g={10} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: WHITE, borderBottomWidth: 1, borderBottomColor: LINE }}>
        <Back label="Back to home" bg={SAND} />
        <View aria-hidden style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }}><Ring key={String(waiting)} size={22} line={15} turn={waiting ? 1200 : 10_000} /></View>
        <Col style={{ flex: 1 }}>
          <T s={16} w={600} role="heading">Fin</T>
          <T s={12} c={GREY}>{waiting ? 'Typing…' : 'Answers in seconds, any time'}</T>
        </Col>
        <Tap to="/call" label="Switch to a call" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: NIGHT }}>
          <Icon d={I.mic} s={15} w={2.4} c={CREAM} /><T s={13} w={600} c={CREAM}>Call</T>
        </Tap>
      </Row>
      <AboveKeyboard>
        {!data ? (error ? <Failed text={error} again={() => void reload()} /> : <Waiting />) : (
          <FlatList inverted data={items} renderItem={row} keyExtractor={(i) => i.key} extraData={now} style={{ flex: 1 }} contentContainerStyle={{ gap: 12, padding: 16 }}
            showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 160 }}
            onEndReachedThreshold={0.4} onEndReached={() => void above()} ListFooterComponent={more ? <View style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}><Ring size={22} line={15} turn={1100} color={RUST} /></View> : undefined} />
        )}
        <Scroll horizontal contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingBottom: 10 }}>
          {data?.chips.map((t) => {
            const off = used.includes(t);
            return (
              <Tap key={t} disabled={off} onPress={() => chip(t)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: PEACH, backgroundColor: WHITE, opacity: off ? 0.4 : 1 }}>
                <T s={14} w={500} c={BRICK}>{t}</T>
              </Tap>
            );
          })}
        </Scroll>
        <Row g={8} style={{ alignItems: 'flex-end', paddingTop: 10, paddingHorizontal: 12, paddingBottom: up ? 10 : edges.bottom, backgroundColor: WHITE, borderTopWidth: 1, borderTopColor: LINE }}>
          <Tap to="/call" label="Talk instead" press={0.94} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: SAND, alignItems: 'center', justifyContent: 'center' }}><Icon d={I.mic} s={19} w={2.2} /></Tap>
          <Field value={draft} onChangeText={setDraft} onSubmitEditing={() => void send(draft)} placeholder="Message Fin" aria-label="Message Fin" multiline rows={1} maxLength={1000} submitBehavior="submit" returnKeyType="send"
            s={15} style={{ flex: 1, minHeight: 46, maxHeight: 122, paddingTop: 13, paddingBottom: 13, paddingHorizontal: 14, lineHeight: 18, borderWidth: 1, borderColor: RIM, borderRadius: 23, backgroundColor: CREAM }} />
          <Tap label="Send" press={0.94} disabled={!draft.trim() || waiting} onPress={() => void send(draft)}>
            <A style={[{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: draft.trim() && !waiting ? RUST : LINE }, glide('backgroundColor', 200)]}>
              <Icon d={I.up} s={18} w={2.3} c={draft.trim() && !waiting ? WHITE : '#9C9A92'} />
            </A>
          </Tap>
        </Row>
      </AboveKeyboard>
    </Screen>
  );
}

/** Newest first, as the list wants them, with a pill where a day begins. */
function lay(d: Chat, older: Message[], more: boolean, mine: Pending | null, now: number): Item[] {
  const all = [...older, ...d.messages], out: Item[] = [];
  const pill = (at: string) => { const t = cap(day(new Date(at))); if (out.findLast((i) => i.pill)?.pill !== t) out.push({ key: 'day' + at, pill: t }); };
  if (!more) {
    const at = all[0]?.at ?? new Date(now).toISOString();
    pill(at);
    out.push({ key: 'hello', m: { who: 'fin', by: null, text: d.greeting, at, card: null, link: null } });
  }
  all.forEach((m, i) => { pill(m.at); out.push({ key: String(m.id), m, old: i < older.length }); });
  // a message that got through although its answer did not
  const there = mine && all.some((m) => m.id > mine.after && m.who === 'you' && m.text === mine.text);
  if (mine && !there) { pill(mine.at); out.push({ key: 'mine' + mine.at, m: { who: 'you', by: null, text: mine.text, at: mine.at, card: null, link: null }, pending: mine }); }
  if (mine && !mine.wrong) out.push({ key: 'typing', typing: true });
  return out.reverse();
}

function Bubble({ item, now, again }: { item: Item; now: number; again: () => void }) {
  const m = item.m!, you = m.who === 'you', wrong = item.pending?.wrong;
  const time = Math.abs(now - new Date(m.at).getTime()) < 60_000 ? 'Now' : clock(new Date(m.at));
  const meta = you ? (item.pending ? time : `${time}, read`) : `${m.who === 'team' ? `${firstName(m.by ?? '')} from the team` : 'Fin'}, ${time}`;
  return (
    <A style={[{ maxWidth: '84%', gap: 6, alignSelf: you ? 'flex-end' : 'flex-start', alignItems: you ? 'flex-end' : 'flex-start' }, !item.old && run(COME, 350, { ease: EASE })]}>
      <View style={[{ paddingVertical: 11, paddingHorizontal: 14, borderRadius: 18 }, you ? { backgroundColor: NIGHT, borderBottomRightRadius: 6, opacity: wrong ? 0.6 : 1 }
        : { backgroundColor: m.who === 'team' ? '#E4EEF7' : WHITE, borderWidth: 1, borderColor: m.who === 'team' ? '#C9DBEB' : LINE, borderBottomLeftRadius: 6 }]}>
        <T s={15} l={22} c={you ? CREAM : INK} selectable>{m.text}</T>
      </View>
      {m.link && <Button t={m.link.t} to={m.link.to as Href} h={44} r={22} s={14} w={600} bg={RUST} c={WHITE} icon={I.next} is={14} iw={2.6} after style={{ paddingHorizontal: 16 }} />}
      {m.card && <ServiceCard card={m.card} />}
      {wrong ? <Tap label={`${wrong} Send it again`} onPress={again} style={{ paddingHorizontal: 4 }}><T s={12} l={17} c={BRICK} style={{ textAlign: 'right' }}>{wrong} <T s={12} w={600} c={BRICK} style={{ textDecorationLine: 'underline' }}>Send it again</T></T></Tap>
        : <T s={11} c={m.who === 'team' ? '#2F5878' : GREY} style={{ paddingHorizontal: 4 }}>{meta}</T>}
    </A>
  );
}

function ServiceCard({ card }: { card: NonNullable<Message['card']> }) {
  const s = pick(useServices(), card.code);
  if (!s) return null;
  const a = AREAS[s.area];
  return (
    <Tap to={`/service/${s.code}`} label={`${s.name}, ${card.price}. See details`} style={{ gap: 6, width: 280, maxWidth: '100%', padding: 14, borderRadius: 18, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
      <View style={{ alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: a.tint }}><T s={11} w={700} c={a.ink}>{a.long}</T></View>
      <T f="serif" s={20} l={25}>{s.name}</T>
      <Row g={6} style={{ alignItems: 'baseline' }}><T f="serif" s={24} w={600}>{card.price}</T>{!!card.days && <T s={13} c={GREY}>{`about ${card.days} days`}</T>}</Row>
      <View style={{ alignSelf: 'flex-start', height: 36, justifyContent: 'center', marginTop: 4, paddingHorizontal: 14, borderRadius: 18, backgroundColor: RUST }}><T s={13} w={600} c={WHITE}>See details</T></View>
    </Tap>
  );
}

function Typing() {
  return (
    <A role="status" aria-label="Fin is typing" style={[{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, borderBottomLeftRadius: 6, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }, run(COME, 300)]}>
      <Row g={4}>{[0, 150, 300].map((d) => <A key={d} style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: GREY }, run(HOP, 1000, { ease: 'ease-in-out', loop: true, delay: d })]} />)}</Row>
      <T s={12} c={GREY}>Checking the price list</T>
    </A>
  );
}
