/** Pieces the animations at the top of the service pages share. */
import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useIsFocused } from 'expo-router';
import { rise } from '@/ui/motion';
import { Scroll } from '@/ui/screen';
import { Tap } from '@/ui/tap';
import { T } from '@/ui/text';
import { CLAY, CREAM, INK, MINT, PINE, WHITE } from '@/ui/theme';

export const SHADOW = '0 18px 40px rgba(0,0,0,0.35)';
export const RULE = '#EFEDE6';
export const HUSH = '#9C9A92';
/** How a new piece comes in. */
export const IN = rise(10);
export const DROP = { from: { opacity: 0, transform: [{ translateY: -14 }, { scale: 0.96 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } };

/** The design's clock: one beat every 700 ms since the start, while the page is in front. `again` starts over. */
export function useBeats() {
  const up = useIsFocused();
  const [s, set] = useState({ n: 0, run: 0 });
  useEffect(() => {
    if (!up) return;
    const t = setInterval(() => set((x) => ({ ...x, n: x.n + 1 })), 700);
    return () => clearInterval(t);
  }, [up, s.run]);
  return { n: s.n, run: s.run, again: () => set((x) => ({ n: 0, run: x.run + 1 })) };
}

/** What plays, and under it what can be chosen. */
export function Play({ children, under }: { children: ReactNode; under: ReactNode }) {
  return <><View style={{ height: 188, marginHorizontal: 18 }}>{children}</View><View style={{ marginTop: 12 }}>{under}</View></>;
}

export function Paper({ bg = WHITE, style, children }: { bg?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={{ flex: 1, borderRadius: 14, boxShadow: SHADOW }}>
      <View style={[{ flex: 1, borderRadius: 14, backgroundColor: bg, overflow: 'hidden' }, style]}>{children}</View>
    </View>
  );
}

export function Pill({ t, bg = MINT, c = PINE }: { t: string; bg?: string; c?: string }) {
  return <View style={{ paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999, backgroundColor: bg }}><T s={10} w={700} c={c}>{t}</T></View>;
}

/** The buttons under it. `on` is the chosen one, -1 none. */
export function Chips({ list, on = -1, pick }: { list: readonly string[]; on?: number; pick: (k: number) => void }) {
  return (
    <Scroll horizontal contentContainerStyle={{ gap: 6, paddingHorizontal: 18 }}>
      {list.map((t, k) => (
        <Tap key={t} aria-pressed={k === on} label={t} hitSlop={5} onPress={() => pick(k)}
          style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: k === on ? CREAM : '#4A4943', backgroundColor: k === on ? CREAM : 'transparent' }}>
          <T s={12} w={600} c={k === on ? INK : '#E6E1D6'}>{t}</T>
        </Tap>
      ))}
    </Scroll>
  );
}

/** The studio's mark standing still, with a dot in another colour. */
export function Mark({ size, line = 15, c = CLAY, dot }: { size: number; line?: number; c?: string; dot: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <Path d="M50 14A36 36 0 1 1 15.48 39.78" fill="none" stroke={c} strokeWidth={line} strokeLinecap="round" />
      <Circle cx={29} cy={21} r={8} fill={dot} />
    </Svg>
  );
}
