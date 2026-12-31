import { useState, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { A, Col, Row } from '@/ui/box';
import { glide, run } from '@/ui/motion';
import { T } from '@/ui/text';
import { GREY, WHITE } from '@/ui/theme';
import { PALETTES, POSTS, SLIDES } from './data';
import { Chips, DROP, Mark, Play, SHADOW, useBeats } from './parts';

type Colors = { bg: string; ink: string; acc: string; soft: string };
const HOVER = { '0%': { transform: [{ translateY: 0 }] }, '50%': { transform: [{ translateY: -6 }] }, '100%': { transform: [{ translateY: 0 }] } };
const FLIP = { from: { opacity: 0, transform: [{ perspective: 600 }, { rotateY: '-40deg' }] }, to: { opacity: 1, transform: [{ perspective: 600 }, { rotateY: '0deg' }] } };
const GROW = { from: { transform: [{ scaleY: 0 }] }, to: { transform: [{ scaleY: 1 }] } };

/** Design work in four palettes: a brand, posts, slides or packaging. */
export function Board({ kind }: { kind: 'brand' | 'posts' | 'deck' | 'print' }) {
  const { n, again } = useBeats();
  const [k, setK] = useState(0);
  const [, bg, ink, acc, soft] = PALETTES[k]!, c = { bg, ink, acc, soft };
  return (
    <Play under={<Chips list={PALETTES.map((p) => p[0])} on={k} pick={(i) => { setK(i); again(); }} />}>
      <A style={[{ flex: 1, justifyContent: 'center', gap: 12, padding: 14, borderRadius: 14, backgroundColor: bg, boxShadow: SHADOW }, glide('backgroundColor', 500)]}>
        {kind === 'brand' ? <Brand c={c} /> : kind === 'posts' ? <Posts c={c} n={n} /> : kind === 'deck' ? <Deck c={c} n={n} /> : <Print c={c} />}
      </A>
    </Play>
  );
}

function Brand({ c }: { c: Colors }) {
  return (
    <>
      <Row g={12}>
        <A style={run(HOVER, 3000, { ease: 'ease-in-out', loop: true })}><Mark size={64} line={14} c={c.acc} dot={c.ink} /></A>
        <Col style={{ flexShrink: 1 }}>
          <T f="serif" w={500} s={22} l={26} c={c.ink}>Bloom Bakery</T>
          <T s={11} w={600} c={c.acc}>Fresh bread by 7 am</T>
        </Col>
        <T f="serif" w={500} s={40} l={40} c={c.acc} style={{ marginLeft: 'auto' }}>Aa</T>
      </Row>
      <Row g={8}>
        {[c.acc, c.soft, c.ink, c.bg].map((h, k) => (
          <A key={k} style={[{ flex: 1, height: 52, justifyContent: 'flex-end', paddingVertical: 3, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(20,20,19,0.1)', backgroundColor: h }, run(DROP, 400, { delay: k * 120 })]}>
            <T f="mono" s={8} c={k === 0 || k === 2 ? WHITE : c.ink}>{h.toUpperCase()}</T>
          </A>
        ))}
      </Row>
    </>
  );
}

function Posts({ c, n }: { c: Colors; n: number }) {
  const side = Math.min(314 / 3, (useWindowDimensions().width - 76) / 3), up = Math.floor(n / 2) % 6;
  return (
    <Row g={6} style={{ flexWrap: 'wrap', alignSelf: 'center', width: side * 3 + 12.5, marginRight: -0.5 }}>
      {POSTS.map(([kind, text], k) => {
        const ink = k % 3 === 1 ? c.ink : WHITE, on = k === up;
        return (
          <A key={kind} style={[{
            width: side, height: side, justifyContent: 'space-between', padding: 6, borderRadius: 9, backgroundColor: [c.acc, c.soft, c.ink][k % 3],
            transform: [{ scale: on ? 1.06 : 1 }], boxShadow: on ? '0 8px 18px rgba(20,20,19,0.25)' : '0 0 0 rgba(20,20,19,0)',
          }, glide('transform', 400)]}>
            <T s={8} w={700} c={ink} style={{ opacity: 0.8 }}>{kind}</T>
            <T f="serif" w={500} s={10} l={12} c={ink}>{text}</T>
          </A>
        );
      })}
    </Row>
  );
}

function Deck({ c, n }: { c: Colors; n: number }) {
  const at = Math.floor(n / 5) % SLIDES.length, [title, text, foot] = SLIDES[at]!;
  return (
    <>
      <A key={at} style={[{ gap: 6, minHeight: 118, padding: 14, borderRadius: 10, backgroundColor: WHITE, boxShadow: '0 8px 20px rgba(20,20,19,0.12)' }, run(FLIP, 500)]}>
        <T f="serif" w={500} s={18} l={22} c={c.ink}>{title}</T>
        <T s={11} l={15} c={GREY}>{text}</T>
        {at === 2 && (
          <Row g={6} style={{ height: 46, alignItems: 'flex-end' }}>
            {[18, 24, 30, 38, 52, 72].map((h, k) => <A key={k} style={[{ flex: 1, height: h * 0.46, borderTopLeftRadius: 3, borderTopRightRadius: 3, transformOrigin: 'bottom', backgroundColor: k === 5 ? c.acc : c.soft }, run(GROW, 500, { delay: k * 80 })]} />)}
          </Row>
        )}
        <T s={10} w={700} c={c.acc} style={{ marginTop: 'auto' }}>{foot}</T>
      </A>
      <Row g={5} aria-hidden style={{ justifyContent: 'center' }}>
        {SLIDES.map((_, k) => <A key={k} style={[{ width: k === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: k === at ? c.acc : c.soft }, glide('width', 300)]} />)}
      </Row>
    </>
  );
}

function Print({ c }: { c: Colors }) {
  const words: ReactNode = (
    <View style={{ alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 6, backgroundColor: c.bg }}>
      <T f="serif" w={500} s={15} c={c.ink}>Bloom Bakery</T>
      <T s={9} c={c.ink} style={{ opacity: 0.8 }}>Sourdough, 500 g</T>
    </View>
  );
  return (
    <View aria-hidden style={{ height: 150 }}>
      {/* the top and the side of the box: the design's two slanted panels */}
      <Svg width={210} height={150} viewBox="0 -10 210 150" style={{ position: 'absolute', left: 0, top: -10 }}>
        <Path d="M40 38L60.1 14H190.1L170 38Z" fill={c.soft} />
        <Path d="M170 14L198 -9.5V100.5L170 124Z" fill={c.ink} fillOpacity={0.85} />
      </Svg>
      <View style={{ position: 'absolute', left: 40, top: 38, width: 130, height: 110, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: c.acc }}>{words}</View>
      <A style={[{ position: 'absolute', right: 16, top: 10, width: 116, padding: 10, borderRadius: 6, backgroundColor: WHITE, boxShadow: '0 10px 22px rgba(20,20,19,0.2)' }, run(HOVER, 3400, { ease: 'ease-in-out', loop: true })]}>
        <T f="serif" w={500} s={13} l={15} c={c.ink}>Fresh by 7 am</T>
        <View style={{ height: 34, marginTop: 6, borderRadius: 6, backgroundColor: c.soft }} />
        <T s={8} c={c.ink} style={{ marginTop: 6 }}>20% off this weekend</T>
      </A>
    </View>
  );
}
