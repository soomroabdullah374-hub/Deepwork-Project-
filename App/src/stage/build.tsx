import { View, type ViewStyle } from 'react-native';
import { A, Row } from '@/ui/box';
import { EASE, run } from '@/ui/motion';
import { T } from '@/ui/text';
import { BLUSH, CLAY, CREAM, GREY, INK, LEAF, LINE, MINT, MIST, MOSS, NIGHT, OAT, PEACH, RUST, SAND, WHITE, type Face, type Weight } from '@/ui/theme';
import type { Build as Site } from './data';
import { Chips, DROP, Paper, Play, useBeats } from './parts';

const ICE = '#E4EEF7';
const ON = { '0%': { opacity: 1 }, '50%': { opacity: 0 }, '100%': { opacity: 1 } };
type Words = { s: number; w?: Weight; f?: Face; c?: string };
type Look = { box: ViewStyle; tiles?: [color: string, height?: number][]; round?: number; words?: Words; tag?: Words & { bg?: string; px?: number; py?: number } };

const LINED: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, backgroundColor: WHITE };
const DARK = { s: 8, c: CREAM, bg: INK };
const LOOKS: Record<string, Look> = {
  nav: { box: { ...LINED, height: 18 }, words: { s: 9, w: 700 }, tag: DARK },
  tabs: { box: { height: 12, flexDirection: 'row', gap: 4 }, tiles: [[LINE], [INK], [LINE], [LINE]] },
  hero: { box: { height: 40, alignItems: 'flex-start', justifyContent: 'center', gap: 4, paddingHorizontal: 8, backgroundColor: PEACH }, words: { s: 12, f: 'serif', w: 500 }, tag: { s: 8, w: 700, c: WHITE, bg: RUST, px: 8, py: 2 } },
  cards: { box: { height: 26, flexDirection: 'row', gap: 5 }, tiles: [[MINT], [ICE], [BLUSH]] },
  products: { box: { height: 30, flexDirection: 'row', gap: 4 }, tiles: [[OAT], [PEACH], [ICE], [MINT]] },
  cart: { box: { ...LINED, height: 18 }, words: { s: 9 }, tag: { s: 9, w: 700 } },
  checkout: { box: { ...LINED, height: 20 }, words: { s: 9 }, tag: { s: 8, c: WHITE, bg: MOSS } },
  form: { box: { ...LINED, height: 24, gap: 5 }, words: { s: 9 }, tag: DARK },
  stats: { box: { height: 24, flexDirection: 'row', gap: 4 }, tiles: [[INK], [MINT], [ICE]] },
  chart: { box: { height: 36, flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingVertical: 3, paddingHorizontal: 6, backgroundColor: WHITE }, round: 2, tiles: [[LEAF, 12], [LEAF, 16.5], [LEAF, 14.4], ['#788C5D', 21], ['#788C5D', 18.6], [MOSS, 27]] },
  table: { box: { height: 24, gap: 3 }, round: 3, tiles: [[LINE], [SAND], [SAND]] },
  footer: { box: { ...LINED, height: 13, backgroundColor: NIGHT }, words: { s: 8, c: MIST } },
};

/** A page that puts itself together, block by block, with the line of code behind each. */
export function Build({ d }: { d: Site }) {
  const { n, again } = useBeats();
  const all = d.lines.length, beat = n % (all + 4);
  return (
    <Play under={<Chips list={['Replay the build']} pick={again} />}>
      <View aria-hidden style={{ flex: 1 }}><Paper bg={CREAM}>
        <Row g={6} style={{ height: 24, paddingHorizontal: 10, backgroundColor: LINE }}>
          {[CLAY, '#E9BC8C', LEAF].map((c) => <View key={c} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} />)}
          <View style={{ flex: 1, height: 15, marginLeft: 8, paddingHorizontal: 8, borderRadius: 6, backgroundColor: WHITE }}><T s={9} l={15} c={GREY} numberOfLines={1}>{d.url}</T></View>
        </Row>
        <View style={{ height: 136, gap: 5, paddingVertical: 7, paddingHorizontal: 9, overflow: 'hidden' }}>
          {d.blocks.slice(0, Math.min(beat + 1, all)).map(([kind, words, tag], k) => <Block key={k} look={LOOKS[kind] ?? LOOKS.cards!} words={words} tag={tag} />)}
        </View>
        <Row g={8} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, paddingHorizontal: 10, backgroundColor: NIGHT }}>
          <T f="mono" s={10} c="#6F6E68">{d.file}</T>
          <T f="mono" s={10} c="#E6E1D6" numberOfLines={1} style={{ flex: 1 }}>{beat < all ? d.lines[beat] : 'Ready. Deployed to ' + d.url}</T>
          <A style={[{ width: 6, height: 12, backgroundColor: CLAY }, run(ON, 1000, { ease: 'step-end', loop: true })]} />
        </Row>
      </Paper></View>
    </Play>
  );
}

function Block({ look, words, tag }: { look: Look; words?: string; tag?: string }) {
  const { box, tiles, round = 5, words: w, tag: g } = look;
  return (
    <A style={[{ flexShrink: 0, borderRadius: 6, overflow: 'hidden' }, box, run(DROP, 450, { ease: EASE })]}>
      {!!words && w && <T s={w.s} w={w.w} f={w.f} c={w.c} numberOfLines={1} style={{ flexShrink: 1 }}>{words}</T>}
      {tiles?.map(([backgroundColor, height], k) => <View key={k} style={{ flex: 1, height, borderRadius: round, backgroundColor }} />)}
      {!!tag && g && <View style={g.bg ? { paddingVertical: g.py ?? 1, paddingHorizontal: g.px ?? 7, borderRadius: 999, backgroundColor: g.bg } : null}><T s={g.s} w={g.w} c={g.c}>{tag}</T></View>}
    </A>
  );
}
