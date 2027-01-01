import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { A, Col, Row } from '@/ui/box';
import { bar, glide, run } from '@/ui/motion';
import { Tap } from '@/ui/tap';
import { T } from '@/ui/text';
import { CLAY, CREAM, INK, MIST, OAT, PALE, PEACH } from '@/ui/theme';
import { SCENES, type Film as Clips } from './data';
import { IN, Play, SHADOW, useBeats } from './parts';

const Hint = ({ t }: { t: string }) => <T s={12} l={34} c={PALE} style={{ paddingHorizontal: 18 }}>{t}</T>;
const FULL = { position: 'absolute', inset: 0 } as const;

/** A short film in four clips, each four beats long. Tapping a clip jumps to it. */
function useFilm(d: Clips) {
  const { n, again } = useBeats();
  const [first, setFirst] = useState(0);
  const at = ((first * 4 + n) % 16) / 16;
  return { clip: (first + Math.floor(n / 4)) % 4, at, secs: Math.round(at * d.total), jump: (k: number) => { setFirst(k); again(); } };
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** An upright clip for social media, with its four parts beside it. */
export function Reel({ d }: { d: Clips }) {
  const { clip, secs, jump } = useFilm(d), [back, big, small] = SCENES[clip]!;
  return (
    <Play under={<Hint t="Click a clip to jump to it" />}>
      <View aria-hidden style={{ position: 'absolute', left: 24, top: 0, width: 106, height: 188, borderRadius: 14, boxShadow: SHADOW }}>
        <A style={[FULL, { borderRadius: 14, overflow: 'hidden', backgroundColor: back }, glide('backgroundColor', 600)]}>
          <Row g={3} style={{ position: 'absolute', left: 6, right: 6, top: 6 }}>
            {[0, 1, 2, 3].map((k) => <View key={k} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: k < clip ? CREAM : k === clip ? PEACH : 'rgba(250,249,245,0.35)' }} />)}
          </Row>
          <A style={[{ position: 'absolute', left: -20, top: 40, width: 120, height: 120, borderRadius: 60, backgroundColor: big, opacity: 0.9 }, glide('backgroundColor', 600)]} />
          <A style={[{ position: 'absolute', right: -10, bottom: 46, width: 60, height: 46, borderRadius: 14, backgroundColor: small, opacity: 0.85 }, glide('backgroundColor', 600)]} />
          <Caption key={clip} t={d.captions[clip]!} s={10} bottom={26} />
        </A>
      </View>
      <Col g={8} style={{ marginLeft: 150, paddingTop: 6 }}>
        <T s={12} c={PALE} style={{ fontVariant: ['tabular-nums'] }}>{`${time(secs)} / ${time(d.total)}`}</T>
        {d.clips.map((t, k) => {
          const on = k === clip, c = on ? INK : MIST;
          return (
            <Tap key={t} label={t} aria-pressed={on} press={0.98} onPress={() => jump(k)} style={{ gap: 1, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: on ? CREAM : '#3A3934', backgroundColor: on ? CREAM : 'transparent' }}>
              <T s={11} w={600} c={c} style={{ opacity: 0.7 }}>{`0${k + 1}`}</T>
              <T s={13} w={600} c={c}>{t}</T>
            </Tap>
          );
        })}
      </Col>
    </Play>
  );
}

/** A film or a podcast across the whole width, with its timeline. */
export function Wide({ d }: { d: Clips }) {
  const { clip, at, jump } = useFilm(d), [back, big, small] = SCENES[clip]!, pod = d.kind === 'pod';
  return (
    <Play under={<Hint t="Click a clip to jump to it" />}>
      <View aria-hidden style={{ height: 142, marginHorizontal: 22, borderRadius: 12, boxShadow: SHADOW }}>
        <A style={[FULL, { borderRadius: 12, overflow: 'hidden', backgroundColor: back }, glide('backgroundColor', 600)]}>
          <A style={[{ position: 'absolute', left: 20, top: 16, width: 110, height: 110, borderRadius: 55, backgroundColor: big, opacity: pod ? 0.25 : 0.9 }, glide('backgroundColor', 600)]} />
          <A style={[{ position: 'absolute', right: 24, bottom: 30, width: 90, height: 60, borderRadius: 14, backgroundColor: small, opacity: pod ? 0.2 : 0.85 }, glide('backgroundColor', 600)]} />
          {pod && <Wave />}
          <Caption key={clip} t={d.captions[clip]!} s={12} bottom={10} />
        </A>
      </View>
      <Col g={5} style={{ marginTop: 10, marginHorizontal: 22 }}>
        <Row g={3} style={{ height: 18 }}>
          {d.clips.map((t, k) => (
            <Tap key={t} label={t} aria-pressed={k === clip} press={1} hitSlop={{ top: 12, bottom: 12 }} onPress={() => jump(k)} style={{ flexGrow: [3, 4, 2.4, 2][k], flexBasis: 12, height: 18, borderRadius: 5, backgroundColor: SCENES[k]![1], opacity: k === clip ? 1 : 0.45 }} />
          ))}
        </Row>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#3A3934' }}>
          <A style={[{ position: 'absolute', top: -3, width: 10, height: 10, marginLeft: -5, borderRadius: 5, backgroundColor: CREAM, left: `${at * 100}%` }, glide('left', 700, 'linear')]} />
        </View>
      </Col>
    </Play>
  );
}

function Caption({ t, s, bottom }: { t: string; s: number; bottom: number }) {
  return (
    <A style={[{ position: 'absolute', left: 8, right: 8, bottom, paddingVertical: 4, paddingHorizontal: 7, borderRadius: 6, backgroundColor: 'rgba(20,20,19,0.78)' }, run(IN, 350)]}>
      <T s={s} w={700} l={s * 1.3} c={CREAM} center>{t}</T>
    </A>
  );
}

const Wave = () => (
  <Row g={3} style={{ position: 'absolute', left: 16, right: 16, top: 40, height: 50 }}>
    {Array.from({ length: 30 }, (_, k) => (
      <A key={k} style={[{ flex: 1, height: 50, borderRadius: 2, backgroundColor: k % 7 < 4 ? PEACH : '#9FC1E3', transform: [{ scaleY: 0.4 }] }, run(bar(0.25), 700 + (k % 5) * 130, { ease: 'ease-in-out', loop: true, delay: (k % 6) * 80 })]} />
    ))}
  </Row>
);

const SAY = {
  '0%': { opacity: 0, transform: [{ translateY: 6 }] }, '20%': { opacity: 0, transform: [{ translateY: 6 }] }, '30%': { opacity: 1, transform: [{ translateY: 0 }] },
  '80%': { opacity: 1, transform: [{ translateY: 0 }] }, '90%': { opacity: 0, transform: [{ translateY: 0 }] }, '100%': { opacity: 0, transform: [{ translateY: 0 }] },
};
const HEAD = { from: { left: '0%' }, to: { left: '100%' } };

/** One long video on the editing table. */
export function Edit() {
  return (
    <Play under={<Hint t="Your footage, cut on the beat with chapters" />}>
      <View aria-hidden style={{ flex: 1 }}>
        <View style={{ alignSelf: 'center', width: 260, height: 146, borderRadius: 10, boxShadow: SHADOW }}>
          <View style={[FULL, { borderRadius: 10, overflow: 'hidden', backgroundColor: SCENES[0][0] }]}>
            <View style={{ position: 'absolute', left: 36.4, top: 17.5, width: 145.6, height: 145.6, borderRadius: 73, backgroundColor: CLAY }} />
            <View style={{ position: 'absolute', right: 26, bottom: 20.4, width: 88.4, height: 63.1, borderRadius: 10, backgroundColor: PEACH }} />
            <A style={[{ position: 'absolute', left: 10, bottom: 10, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 5, backgroundColor: 'rgba(20,20,19,0.75)' }, run(SAY, 3000, { ease: 'ease-in-out', loop: true })]}><T s={12} w={600} c={CREAM}>Mistake one: cold butter</T></A>
          </View>
        </View>
        <Col g={5} style={{ position: 'absolute', left: 6, right: 6, bottom: 0 }}>
          <Row g={3} style={{ height: 22 }}>
            {([[2, PEACH], [3, CLAY], [1.4, OAT], [2.4, CLAY]] as const).map(([flex, backgroundColor], k) => <View key={k} style={{ flex, height: 22, borderRadius: 5, backgroundColor }} />)}
          </Row>
          {/* the sound: a stroke of 2 px every 5 */}
          <View style={{ height: 10, borderRadius: 4, overflow: 'hidden' }}><Svg width={1200} height={10}><Path d="M0 5H1200" stroke="#6F6E68" strokeWidth={10} strokeDasharray={[2, 3]} /></Svg></View>
          <A style={[{ position: 'absolute', top: -6, bottom: -4, width: 2, backgroundColor: CREAM }, run(HEAD, 4000, { ease: 'linear', loop: true })]} />
        </Col>
      </View>
    </Play>
  );
}
