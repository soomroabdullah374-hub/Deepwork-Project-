import { useState } from 'react';
import { View, useWindowDimensions, type ViewStyle } from 'react-native';
import { cubicBezier } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { A } from '@/ui/box';
import { run } from '@/ui/motion';
import { T } from '@/ui/text';
import { CLAY, COAL, CREAM, GREY, LINE, MIST, NIGHT, PALE, PEACH, RUST } from '@/ui/theme';
import { CURVES } from './data';
import { Chips, Mark, Play, useBeats } from './parts';

const NAMES = { walk: 'Character walk', logo: 'Logo reveal', strip: 'Name strip slides in', turn: 'Product turntable' };
export type Actor = keyof typeof NAMES;
const SMALL: ViewStyle = { position: 'absolute', left: 14, bottom: 38, width: 40, height: 40 };

/** Something moves across the stage the way the curve beside it says. */
export function Curve({ actor }: { actor: Actor }) {
  const { run: round, again } = useBeats();
  const [k, setK] = useState(0);
  const [name, p] = CURVES[k]!;
  const code = `bezier(${p.join(',')})`, panel = Math.max(128, 20.4 + code.length * 5.4);
  const far = useWindowDimensions().width - 36 - panel - 70;      // the room to the right of it
  const at = (x: number, y: number) => `${10 + x * 100} ${110 - y * 100}`, a = at(p[0], p[1]), b = at(p[2], p[3]);
  const turned = (r: string) => (actor === 'turn' ? [{ rotate: r }] : []);
  const move = run({ from: { transform: [{ translateX: 0 }, ...turned('0deg')] }, to: { transform: [{ translateX: far }, ...turned('180deg')] } }, 1800, { ease: cubicBezier(...p), delay: 200, loop: true, back: true });
  return (
    <Play under={<Chips list={CURVES.map((c) => c[0])} on={k} pick={(i) => { setK(i); again(); }} />}>
      <View style={{ flex: 1, flexDirection: 'row', gap: 10 }}>
        <View style={{ width: panel, gap: 6, padding: 10, borderRadius: 14, backgroundColor: COAL }}>
          <T s={11} c={PALE}>Easing curve</T>
          <Svg width={108} height={108} viewBox="0 0 120 120" role="img" aria-label={`${name} easing curve`}>
            <Path d="M10 110H110M10 10V110" stroke="#3A3934" strokeWidth={1.5} fill="none" />
            <Path d={`M10 110 L${a}`} stroke="#6F6E68" strokeWidth={1.5} fill="none" />
            <Path d={`M110 10 L${b}`} stroke="#6F6E68" strokeWidth={1.5} fill="none" />
            <Path d={`M10 110 C${a} ${b} 110 10`} stroke={CLAY} strokeWidth={3.5} fill="none" strokeLinecap="round" />
            {[a, b].map((c, i) => <Circle key={i} cx={Number(c.split(' ')[0])} cy={Number(c.split(' ')[1])} r={5} fill={PEACH} />)}
          </Svg>
          <T f="mono" s={9} c={MIST} maxFontSizeMultiplier={1}>{`cubic-\n${code}`}</T>
        </View>
        <View aria-hidden style={{ flex: 1, borderRadius: 14, backgroundColor: CREAM, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 14, right: 14, bottom: 34, height: 2, backgroundColor: LINE }} />
          {actor === 'strip' ? (
            <A key={round} style={[{ position: 'absolute', left: 0, bottom: 48, width: 116, paddingVertical: 6, paddingHorizontal: 8, borderTopRightRadius: 8, borderBottomRightRadius: 8, borderLeftWidth: 4, borderLeftColor: CLAY, backgroundColor: NIGHT }, move]}>
              <T s={10} w={700} c={CREAM}>Sara Ahmed</T>
              <T s={8} c={PEACH} numberOfLines={1}>Founder, Bloom Bakery</T>
            </A>
          ) : <A key={round} style={[SMALL, move]}>{actor === 'walk' ? <Walker /> : actor === 'logo' ? <Mark size={40} dot={RUST} /> : <Cube />}</A>}
          <T s={10} c={GREY} style={{ position: 'absolute', left: 14, bottom: 10 }}>{`${NAMES[actor]}, ${name.toLowerCase()}`}</T>
        </View>
      </View>
    </Play>
  );
}

const Walker = () => (
  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: CLAY }}>
    <View style={{ position: 'absolute', left: 11, top: 14, width: 5, height: 7, borderRadius: 3, backgroundColor: NIGHT }} />
    <View style={{ position: 'absolute', right: 11, top: 14, width: 5, height: 7, borderRadius: 3, backgroundColor: NIGHT }} />
    <View style={{ position: 'absolute', left: 13, bottom: 9, width: 14, height: 6, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, backgroundColor: NIGHT }} />
  </View>
);

const Cube = () => (
  <Svg width={40} height={40}>
    <Defs><LinearGradient id="cube" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#6A9BCC" /><Stop offset="1" stopColor="#38668F" /></LinearGradient></Defs>
    <Rect width={40} height={40} rx={8} fill="url(#cube)" />
    <Rect x={8} y={8} width={12} height={12} rx={3} fill="#FFFFFF" fillOpacity={0.5} />
  </Svg>
);
