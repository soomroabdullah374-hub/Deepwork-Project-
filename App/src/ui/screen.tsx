import type { ComponentRef, ReactNode, Ref } from 'react';
import { RefreshControl, ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, I } from './icon';
import { Tap } from './tap';
import { CREAM, INK, LINE, NIGHT, RUST, WHITE } from './theme';

/** The design's distance to the top and bottom of the phone, kept clear of the clock, the camera and the home bar. */
export function useEdges(top: number, bottom = 0) {
  const e = useSafeAreaInsets();
  return { top: e.top ? Math.max(top, e.top + 6) : top, bottom: e.bottom ? Math.max(bottom, e.bottom + 8) : bottom };
}

/** `dark` screens get light letters in the phone's status bar. */
export function Screen({ dark = false, bg, style, children }: { dark?: boolean; bg?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={[{ flex: 1, backgroundColor: bg ?? (dark ? NIGHT : CREAM) }, style]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {children}
    </View>
  );
}

export type Scroller = ComponentRef<typeof ScrollView>;
type ScrollProps = Omit<ScrollViewProps, 'style' | 'ref'> & { ref?: Ref<Scroller>; style?: StyleProp<ViewStyle>; /** pull down to ask again */ refresh?: () => Promise<unknown>; busy?: boolean };

export function Scroll({ refresh, busy = false, style, ...rest }: ScrollProps) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      refreshControl={refresh ? <RefreshControl refreshing={busy} onRefresh={() => void refresh()} tintColor={RUST} colors={[RUST]} /> : undefined}
      {...rest} style={[{ flex: 1 }, style]} />
  );
}

/** Back to where the customer came from; home when the app opened right here (a notification, a link). */
export function useBack() {
  const router = useRouter();
  return () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
}

/** The square button most screens start with. */
export function Back({ onPress, bg = WHITE, label = 'Back', icon = I.back }: { onPress?: () => void; bg?: string; label?: string; icon?: string }) {
  const back = useBack();
  const onDark = bg.startsWith('#2');
  return (
    <Tap label={label} onPress={onPress ?? back} press={0.94} style={{
      width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: bg === WHITE ? 1 : 0, borderColor: LINE,
    }}>
      <Icon d={icon} s={18} w={2.4} c={onDark ? CREAM : INK} />
    </Tap>
  );
}
