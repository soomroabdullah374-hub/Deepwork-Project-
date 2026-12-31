import { View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { EASE, glide, pop, run, spin, trace } from './motion';
import { CLAY } from './theme';

const Arc = Animated.createAnimatedComponent(Circle);
const LENGTH = 238.76, OPEN = 191.01;
const DRAW = { from: { strokeDasharray: [0, LENGTH] }, to: { strokeDasharray: [OPEN, LENGTH] } };

type Props = {
  size: number;
  /** thickness of the line on the design's 100 x 100 grid */ line: number;
  color?: string;
  /** one turn, in ms; 0 stands still */ turn?: number;
  /** ms until it starts to turn */ wait?: number;
  /** draws itself in when it appears: [ms for the ring, ms for the dot, ms before the dot] */ draw?: [number, number, number];
  label?: string;
};

/** Fin: the open ring with its dot. */
export function Ring({ size, line, color = CLAY, turn = 0, wait = 0, draw, label }: Props) {
  const dot = 15 * size / 100;
  return (
    <Animated.View role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}
      style={[{ width: size, height: size }, turn ? run(spin, turn, { ease: 'linear', loop: true, delay: wait }) : null]}>
      {/* turned, so that the drawing starts at the top */}
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ transform: [{ rotate: '-90deg' }] }}>
        <Arc cx={50} cy={50} r={38} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round"
          strokeDasharray={[OPEN, LENGTH]}
          animatedProps={draw && trace(DRAW, draw[0], { ease: EASE })} />
      </Svg>
      <Animated.View style={[{
        position: 'absolute', left: 27.7 * size / 100 - dot / 2, top: 19.3 * size / 100 - dot / 2, width: dot, height: dot, borderRadius: dot, backgroundColor: color,
      }, glide('backgroundColor', 300), draw ? run(pop, draw[1], { delay: draw[2] }) : null]} />
    </Animated.View>
  );
}

/** The circles that run outwards from it. */
export function Ripples({ size, color, ms, count = 2, from = 0.7, to = 1.9, opacity = 0.6, gap, on = true }: {
  size: number; color: string; ms: number; count?: number; from?: number; to?: number; opacity?: number; /** ms between them */ gap?: number; on?: boolean;
}) {
  const base: ViewStyle = { position: 'absolute', width: size, height: size, borderRadius: size, borderWidth: 1.5, borderColor: color };
  return (
    <View aria-hidden pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, k) => (
        <Animated.View key={k} style={[base, on
          ? [{ opacity: 0 }, run({ '0%': { transform: [{ scale: from }], opacity }, '100%': { transform: [{ scale: to }], opacity: 0 } }, ms, { ease: 'ease-out', loop: true, delay: k * (gap ?? ms / count) })]
          : { opacity: 0 }]} />
      ))}
    </View>
  );
}
