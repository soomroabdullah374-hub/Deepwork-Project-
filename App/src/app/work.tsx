import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { canStart } from '@/data/project';
import { AREAS } from '@/data/services';
import { WORK, type Work } from '@/data/work';
import { plural } from '@/lib/words';
import { A, Col, Row } from '@/ui/box';
import { Button } from '@/ui/button';
import { Icon, I } from '@/ui/icon';
import { EASE, rise, run, type Frames } from '@/ui/motion';
import { Back, Screen, Scroll, useEdges, type Scroller } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { Tap } from '@/ui/tap';
import { H, T } from '@/ui/text';
import { BRICK, CREAM, GREY, INK, LINE, NIGHT, PEACH, PINE, RIM, RUST, SAND, WHITE } from '@/ui/theme';

const FILTERS = ['All', 'Development', 'AI', 'Data', 'Video', 'Animation', 'Design'] as const;
const COME = rise(12);
const FLOAT: Frames = { '0%': { transform: [{ translateY: 0 }] }, '50%': { transform: [{ translateY: -6 }] }, '100%': { transform: [{ translateY: 0 }] } };

export default function OurWork() {
  const edges = useEdges(16, 24), box = useRef<Scroller>(null);
  const [area, setArea] = useState<(typeof FILTERS)[number]>('All'), [open, setOpen] = useState<Work | null>(null);
  const list = WORK.filter((w) => area === 'All' || w.area === area);
  return (
    <Screen>
      <Col g={12} style={{ paddingTop: edges.top, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Row g={10}><Back label="Back to home" /><H s={28} l={34} style={{ flex: 1 }}>Our work</H></Row>
        <Scroll horizontal role="tablist" aria-label="Areas" style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
          {FILTERS.map((t) => (
            <Tap key={t} role="tab" aria-selected={area === t} label={t} onPress={() => { setArea(t); box.current?.scrollTo({ y: 0, animated: false }); }}
              style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: area === t ? INK : RIM, backgroundColor: area === t ? INK : WHITE }}>
              <T s={14} w={600} c={area === t ? CREAM : INK}>{t}</T>
            </Tap>
          ))}
        </Scroll>
      </Col>
      <Scroll ref={box} contentContainerStyle={{ gap: 14, paddingTop: 6, paddingHorizontal: 16, paddingBottom: edges.bottom }}>
        <T s={13} c={GREY} aria-live="polite">{`${plural(list.length, 'project')}${area === 'All' ? ', most ordered through Fin' : ''}`}</T>
        {list.map((w, k) => (
          <A key={area + w.name} style={run(COME, 400, { ease: EASE, delay: Math.min(k, 6) * 60 })}>
            <Tap onPress={() => setOpen(w)} label={`${w.name}. ${w.what}. ${w.area}`} press={0.98} style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}>
              <Art w={w} h={150}><Kind w={w} style={{ position: 'absolute', left: 12, bottom: 12 }} /></Art>
              <Col g={4} style={{ paddingTop: 14, paddingHorizontal: 14, paddingBottom: 16 }}>
                <T f="serif" s={22} l={27}>{w.name}</T>
                <T s={14} c={GREY}>{w.what}</T>
                <Row g={8} style={{ marginTop: 6 }}><Tag t={w.time} bg={SAND} c={INK} w={600} /><Tag t={w.fin ? 'Ordered through Fin' : 'Web request'} bg={w.fin ? NIGHT : SAND} c={w.fin ? PEACH : INK} w={600} /></Row>
              </Col>
            </Tap>
          </A>
        ))}
      </Scroll>
      {open && <Detail w={open} close={() => setOpen(null)} />}
    </Screen>
  );
}

function Art({ w, h, float = false, children }: { w: Work; h: number; float?: boolean; children?: ReactNode }) {
  return (
    <View aria-hidden={!children} style={{ height: h, overflow: 'hidden', backgroundColor: w.bg }}>
      {w.shapes.map((s, k) => <A key={k} aria-hidden style={[{ position: 'absolute' }, s, float && run(FLOAT, 3000 + k * 500, { ease: 'ease-in-out', loop: true, delay: k * 300 })]} />)}
      {children}
    </View>
  );
}

const Tag = ({ t, bg, c, s = 12, w }: { t: string; bg: string; c: string; s?: number; w: 600 | 700 }) => (
  <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: bg }}><T s={s} w={w} c={c}>{t}</T></View>
);
const Kind = ({ w, style }: { w: Work; style: object }) => <View style={style}><Tag t={w.area} bg={AREAS[w.area].tint} c={AREAS[w.area].ink} s={11} w={700} /></View>;

function Detail({ w, close }: { w: Work; close: () => void }) {
  const edges = useEdges(0, 28), facts = [['Services', w.services], ['Time', w.time], ['Order came in', w.fin ? 'Phone call with Fin' : 'Web request'], ['Quoted', w.price]] as const;
  return (
    <Sheet label={w.name} close={close} bare>
      <Scroll fit>
        <Art w={w} h={200} float />
        <Col g={14} style={{ paddingTop: 18, paddingHorizontal: 18, paddingBottom: edges.bottom }}>
          <Kind w={w} style={{ alignSelf: 'flex-start' }} />
          <H s={30} l={35}>{w.name}</H>
          <T s={15} c={GREY}>{w.what}</T>
          <Col g={4}><T s={12} w={700} c={BRICK}>The problem</T><T s={16} l={25}>{w.problem}</T></Col>
          <Col g={4}><T s={12} w={700} c={PINE}>What we made</T><T s={16} l={25}>{w.made}</T></Col>
          <Col g={8}>
            {[facts.slice(0, 2), facts.slice(2)].map((pair, k) => (
              <Row key={k} g={8} style={{ alignItems: 'stretch' }}>
                {pair.map(([l, v]) => <Col key={l} g={2} style={{ flex: 1, padding: 12, borderRadius: 14, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE }}><T s={11} c={GREY}>{l}</T><T s={14} w={600}>{v}</T></Col>)}
              </Row>
            ))}
          </Col>
          <Button t="Start something like this" to={w.codes.every(canStart) ? `/request?pick=${w.codes.join(',')}` : `/service/${w.codes[0]!}`} h={54} r={18} bg={RUST} c={WHITE} />
          <Button t="Ask Fin what it would cost" to={`/call?about=${w.codes[0]!}`} h={50} r={18} s={15} w={600} bg={WHITE} c={INK} line={RIM} />
        </Col>
      </Scroll>
      <View style={{ position: 'absolute', top: 14, right: 14 }}>
        <Tap label="Close" onPress={close} press={0.94} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(250,249,245,0.92)' }}><Icon d={I.close} s={16} w={2.6} /></Tap>
      </View>
    </Sheet>
  );
}
