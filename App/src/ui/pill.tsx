import { View } from 'react-native';
import { cancelled, label } from '@/lib/orders';
import type { Order } from '@/lib/types';
import { T } from './text';
import { BLUSH, BRICK, GREY, MINT, PINE, SAND } from './theme';

/** "Step 3 of 5", "Delivered" */
export function Pill({ o }: { o: Order }) {
  const [bg, c] = cancelled(o) ? [SAND, GREY] : o.step >= 5 ? [MINT, PINE] : [BLUSH, BRICK];
  return <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: bg }}><T s={11} w={700} c={c}>{label(o)}</T></View>;
}
