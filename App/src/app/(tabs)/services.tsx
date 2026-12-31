import { useDeferredValue, useState } from 'react';
import { View } from 'react-native';
import { AREAS, AREA_LIST, useServices, type Area, type Service } from '@/data/services';
import { money, plural } from '@/lib/words';
import { A, Col } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { EASE, rise, run } from '@/ui/motion';
import { Ring } from '@/ui/ring';
import { Screen, Scroll, useEdges } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { Field, H, T } from '@/ui/text';
import { CREAM, GREY, INK, LINE, MIST, NIGHT, PEACH, RIM, WHITE } from '@/ui/theme';

const found = (s: Service, q: string) => `${s.name} ${s.short} ${AREAS[s.area].name}`.toLowerCase().includes(q);

/** All 28 services: search, one area at a time, and a way to Fin for who isn't sure. */
export default function Services() {
  const edges = useEdges(18), all = useServices();
  const [area, setArea] = useState<Area | 'All'>('All'), [words, setWords] = useState('');
  const q = useDeferredValue(words.trim().toLowerCase());
  const list = all.filter((s) => (area === 'All' || s.area === area) && (!q || found(s, q)));
  return (
    <Screen>
      <Col g={12} style={{ paddingTop: edges.top, paddingHorizontal: 18, paddingBottom: 10 }}>
        <H s={34} l={40} role="heading">Services</H>
        <View>
          <Field value={words} onChangeText={setWords} placeholder={`Search ${all.length} services`} aria-label="Search services" role="searchbox" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
            s={15} style={{ height: 48, paddingLeft: 40, paddingRight: 14, borderWidth: 1, borderColor: RIM, borderRadius: 16, backgroundColor: WHITE }} />
          <View pointerEvents="none" style={{ position: 'absolute', left: 14, top: 15 }}><Icon d={I.search} s={17} w={2.2} c={GREY} /></View>
        </View>
        <Scroll horizontal role="tablist" aria-label="Areas" style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 18 }}>
          {(['All', ...AREA_LIST] as const).map((a) => {
            const on = a === area;
            return (
              <Tap key={a} role="tab" aria-selected={on} onPress={() => setArea(a)} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: on ? INK : RIM, backgroundColor: on ? INK : WHITE }}>
                {a !== 'All' && <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: AREAS[a].color }} />}
                <T s={14} w={600} c={on ? CREAM : INK}>{a === 'All' ? 'All' : AREAS[a].name}</T>
              </Tap>
            );
          })}
        </Scroll>
      </Col>
      <Scroll contentContainerStyle={{ gap: 10, paddingTop: 4, paddingHorizontal: 18, paddingBottom: 20 }}>
        <Tap to="/call" label="Not sure what you need? Describe it to Fin and get a price" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: NIGHT }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#2E2D29', alignItems: 'center', justifyContent: 'center' }}><Ring size={22} line={15} turn={9000} /></View>
          <Col style={{ flex: 1 }}>
            <T s={15} w={600} c={CREAM}>Not sure what you need?</T>
            <T s={13} c={MIST}>Describe it to Fin and get a price</T>
          </Col>
          <Icon d={I.next} s={16} w={2.4} c={PEACH} />
        </Tap>
        <T s={13} c={GREY} aria-live="polite" style={{ paddingTop: 4, paddingHorizontal: 2 }}>{list.length === all.length ? `${all.length} services, prices as Fin quotes them` : plural(list.length, 'service')}</T>
        <Col key={`${area}|${q}`} g={10}>{list.map((s, i) => <One key={s.code} s={s} i={i} />)}</Col>
        {!list.length && (
          <Col g={8} style={{ alignItems: 'center', paddingVertical: 30, paddingHorizontal: 10 }}>
            <T s={16} w={600}>Nothing matches that</T>
            <T s={14} l={21} c={GREY} center>Try another word, or ask Fin. It can price custom work too.</T>
            <Button t="Clear the search" onPress={() => { setWords(''); setArea('All'); }} h={44} r={22} s={14} w={600} bg={WHITE} c={INK} line={RIM} style={{ paddingHorizontal: 16 }} />
          </Col>
        )}
      </Scroll>
    </Screen>
  );
}

function One({ s, i }: { s: Service; i: number }) {
  const a = AREAS[s.area], off = s.av === 'paused';
  const price = off ? 'Paused' : s.cents ? money(s.cents) : 'Quote', unit = off ? 'not taking orders' : !s.cents ? 'after a short call' : s.per ? `per ${s.per}` : `${s.days} days`;
  return (
    <A style={run(rise(10), 400, { ease: EASE, delay: Math.min(i, 8) * 40 })}>
      <Tap to={`/service/${s.code}`} label={`${s.name}, ${price}, ${unit}`} press={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: a.tint }}><Icon d={a.icon} s={18} w={2.2} c={a.ink} /></View>
        <Col g={2} style={{ flex: 1 }}>
          <T s={15} l={20} w={600}>{s.name}</T>
          <T s={13} l={18} c={GREY}>{s.short}</T>
        </Col>
        <Col g={2} style={{ alignItems: 'flex-end' }}>
          <T f="serif" s={17} w={600}>{price}</T>
          <T s={11} c={GREY}>{unit}</T>
        </Col>
      </Tap>
    </A>
  );
}
