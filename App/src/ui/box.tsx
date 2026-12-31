import type { ComponentProps, ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

type Props = Omit<ViewProps, 'style'> & { g?: number; style?: StyleProp<ViewStyle>; children?: ReactNode };

/** Side by side, centred, with a gap. */
export function Row({ g, style, ...p }: Props) {
  return <View {...p} style={[{ flexDirection: 'row', alignItems: 'center', gap: g }, style]} />;
}

/** One under the other, with a gap. */
export function Col({ g, style, ...p }: Props) {
  return <View {...p} style={[{ gap: g }, style]} />;
}

/** A box that moves: give it `run(...)` or `glide(...)` in its style. */
export const A = Animated.View;
export type AProps = ComponentProps<typeof Animated.View>;

export const Grow = () => <View style={{ flex: 1 }} />;
