import { View } from 'react-native';
import { A } from './box';
import { EASE, rise, run } from './motion';
import { Ring } from './ring';
import { T } from './text';
import { CLAY, CREAM, INK } from './theme';

/** "DeepWork", with Fin's ring as the first o. */
export function Logo({ size = 20, dark = false }: { size?: number; dark?: boolean }) {
  const box = size * 0.56, c = dark ? CREAM : INK;
  const word = (t: string, delay: number) => (
    <A style={run(rise(6), 500, { ease: EASE, delay })}><T f="serif" w={600} s={size} l={size * 1.3} ls={-0.02} c={c} aria-hidden>{t}</T></A>
  );
  return (
    <View role="img" aria-label="DeepWork" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: Math.max(0, 4 - size * 0.15) }}>
      {word('DeepW', 100)}
      <View style={{ width: box, height: box, marginHorizontal: size * 0.02, transform: [{ translateY: size * 0.09 }] }}>
        <Ring size={box} line={box < 20 ? 18 : 15} color={dark ? CLAY : '#C96442'} draw={[900, 550, 850]} />
      </View>
      {word('rk', 300)}
    </View>
  );
}
