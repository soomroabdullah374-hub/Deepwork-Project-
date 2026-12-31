/** While something is on its way, and when it did not come. */
import { View } from 'react-native';
import { A } from './box';
import { Button } from './button';
import { rise, run } from './motion';
import { Ring } from './ring';
import { T } from './text';
import { BLUSH, BRICK, CREAM, GREY, INK, RUST, WHITE } from './theme';

export function Waiting() {
  return <View role="status" aria-label="Loading" style={{ flex: 1, minHeight: 160, alignItems: 'center', justifyContent: 'center' }}><Ring size={34} line={15} color={RUST} turn={1100} /></View>;
}

export function Failed({ text, again }: { text: string; again: () => void }) {
  return (
    <View role="alert" style={{ flex: 1, minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 32 }}>
      <T s={15} l={22} c={GREY} center>{text}</T>
      <Button t="Try again" onPress={again} h={44} r={22} s={14} w={600} bg={INK} c={CREAM} style={{ paddingHorizontal: 20 }} />
    </View>
  );
}

/** Something that did not work, next to the button it is about. */
export function Note({ t, bg = BLUSH }: { t: string; bg?: string }) {
  if (!t) return null;
  return <A role="alert" style={[{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: bg }, run(rise(8), 300)]}><T s={14} l={20} c={bg === WHITE ? RUST : BRICK}>{t}</T></A>;
}
