import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { A, Row } from '@/ui/box';
import { EASE, run, trace } from '@/ui/motion';
import { T } from '@/ui/text';
import { CLAY, CREAM, GREY, INK, MOSS } from '@/ui/theme';
import type { Chart as Numbers } from './data';
import { Chips, IN, Paper, Pill, Play, RULE, useBeats } from './parts';

const Line = Animated.createAnimatedComponent(Path);
const DRAW = { from: { strokeDashoffset: 1600 }, to: { strokeDashoffset: 0 } };
const RANGES = [['7 days', 7], ['30 days', 30], ['12 months', 12]] as const;
type Point = [x: number, y: number];
const path = (p: Point[]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

/** The design's example numbers, as lines on its 520 x 140 grid. */
function plot(d: Numbers, seed: number, range: number) {
  const n = RANGES[range]![1], shift = seed * 1.7 + range;
  const v = Array.from({ length: n }, (_, i) => d.base * (1 + 0.22 * Math.sin(i * 0.9 + shift) + 0.08 * Math.cos(i * 2.3 + shift) + i * (range === 2 ? 0.05 : 0.012)));
  const cut = d.ahead ? Math.max(2, Math.round(n * 0.62)) : n;
  const low = Math.min(...v) * 0.85, high = Math.max(...v) * (d.ahead ? 1.2 : 1.06);
  const x = (i: number) => 10 + (i / (n - 1)) * 500, y = (k: number) => 130 - ((k - low) / (high - low)) * 115;
  const line = v.slice(0, cut).map((k, i): Point => [x(i), y(k)]);
  const ahead = d.ahead ? v.slice(cut - 1).map((k, i): Point => [x(cut - 1 + i), y(k * 1.04)]) : [];
  const band = [...ahead.map(([a, b], i): Point => [a, b - 8 - i * 3]), ...ahead.map(([a, b], i): Point => [a, b + 8 + i * 3]).reverse()];
  const top = v.indexOf(Math.max(...v.slice(0, cut))), best = Math.round(v[top]!);
  return {
    line: path(line), area: `${path(line)} L${x(cut - 1).toFixed(1)} 135 L10 135 Z`, ahead: path(ahead), band: ahead.length ? path(band) + ' Z' : '',
    top: x(top), best: d.unit === 'k' ? `Rs ${best}k` : `${best} orders`,
  };
}

/** Numbers on one screen: the line draws itself again for every period. */
export function Chart({ d, seed }: { d: Numbers; seed: number }) {
  const { run: round, again } = useBeats();
  const [range, setRange] = useState(0);
  const wide = useWindowDimensions().width - 56;
  const p = plot(d, seed, range);
  return (
    <Play under={<Chips list={RANGES.map((r) => r[0])} on={range} pick={(k) => { setRange(k); again(); }} />}>
      <Paper style={{ gap: 6, paddingTop: 10, paddingHorizontal: 10, paddingBottom: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T s={12} w={700}>{d.title}</T>
          <Pill t={d.mode} />
        </Row>
        <Row g={6} style={{ alignItems: 'stretch' }}>
          {d.kpis.map(([label, value, note]) => (
            <View key={label} style={{ flex: 1, paddingVertical: 5, paddingHorizontal: 7, borderRadius: 9, backgroundColor: CREAM }}>
              <T s={9} c={GREY} numberOfLines={1}>{label}</T>
              <T s={13} w={700} numberOfLines={1}>{value}</T>
              <T s={9} c={MOSS} numberOfLines={1}>{note}</T>
            </View>
          ))}
        </Row>
        <View key={round}>
          <Svg width={wide} height={86} viewBox="0 0 520 140" preserveAspectRatio="none" role="img" aria-label={`${d.title}, ${RANGES[range]![0]}`}>
            <Path d="M10 30H510M10 72H510M10 114H510" stroke={RULE} strokeWidth={1} fill="none" />
            {!!p.band && <Path d={p.band} fill="rgba(217,119,87,0.16)" />}
            <Path d={p.area} fill="rgba(120,140,93,0.14)" />
            <Line d={p.line} fill="none" stroke={MOSS} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={[1600]} animatedProps={trace(DRAW, 1600, { ease: EASE })} />
            {!!p.ahead && <Path d={p.ahead} fill="none" stroke={CLAY} strokeWidth={3.5} strokeDasharray={[8, 7]} strokeLinecap="round" />}
          </Svg>
          {!d.ahead && (
            <A style={[{ position: 'absolute', top: 0, left: Math.min(wide - 104, Math.max(0, p.top * wide / 520 - 40)), paddingVertical: 2, paddingHorizontal: 7, borderRadius: 999, backgroundColor: INK }, run(IN, 400, { delay: 1200 })]}>
              <T s={9} w={700} c={CREAM}>{d.pin ?? `Best: ${p.best}`}</T>
            </A>
          )}
        </View>
      </Paper>
    </Play>
  );
}
