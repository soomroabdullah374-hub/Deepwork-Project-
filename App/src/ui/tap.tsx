import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useRouter, type Href } from 'expo-router';
import { EASE, glide } from './motion';

const Pressed = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  /** where it goes */ to?: Href;
  /** what a screen reader says */ label?: string;
  /** how small it gets under the finger; the design uses .97 for cards and .94 in a call */ press?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** Anything that can be tapped. */
export function Tap({ to, label, press = 0.97, style, onPress, onPressOut, role, ...rest }: Props) {
  const [down, setDown] = useState(false);
  const router = useRouter();
  return (
    <Pressed role={role ?? (to ? 'link' : 'button')} aria-label={label} hitSlop={2} {...rest}
      onPressIn={() => setDown(true)} onPressOut={(e) => { setDown(false); onPressOut?.(e); }}
      onPress={(e) => { onPress?.(e); if (to) router.push(to); }}
      style={[style, press < 1 && [glide('transform', 200, EASE), { transform: [{ scale: down ? press : 1 }] }]]} />
  );
}
