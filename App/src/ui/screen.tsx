import { useCallback, useRef, type ComponentRef, type ReactNode, type Ref } from 'react';
import { RefreshControl, ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, I } from './icon';
import { useFieldInView } from './keyboard';
import { Tap } from './tap';
import { CREAM, INK, LINE, NIGHT, RUST, SAND, WHITE } from './theme';

/** The design's distance to the top and bottom of the phone, kept clear of the clock, the camera and the home bar. */
export function useEdges(top: number, bottom = 0) {
  const e = useSafeAreaInsets();
  return { top: e.top ? Math.max(top, e.top + 6) : top, bottom: e.bottom ? Math.max(bottom, e.bottom + 8) : bottom };
}

/** `dark` screens get light letters in the phone's status bar. */
export function Screen({ dark = false, bg, style, children }: { dark?: boolean; bg?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={[{ flex: 1, backgroundColor: bg ?? (dark ? NIGHT : CREAM) }, style]}>
      {useIsFocused() && <StatusBar style={dark ? 'light' : 'dark'} />}
      {children}
    </View>
  );
}

export type Scroller = ComponentRef<typeof ScrollView>;
type ScrollProps = Omit<ScrollViewProps, 'style' | 'ref' | 'onScroll'> & {
  ref?: Ref<Scroller>; style?: StyleProp<ViewStyle>;
  /** pull down to ask again */ refresh?: () => Promise<unknown>; busy?: boolean;
  /** there are fields in it: the one being typed in is kept in view */ fields?: boolean;
  /** how far down it is */ onY?: (y: number) => void;
  /** only as tall as what is in it, up to the room there is */ fit?: boolean;
};

export function Scroll({ refresh, busy = false, fields = false, fit = false, onY, style, ref, ...rest }: ScrollProps) {
  const own = useRef<Scroller>(null), y = useFieldInView(own, fields);
  const both = useCallback((x: Scroller | null) => { own.current = x; if (typeof ref === 'function') ref(x); else if (ref) ref.current = x; }, [ref]);
  return (
    <ScrollView ref={both} onScroll={fields || onY ? (e) => { y.current = e.nativeEvent.contentOffset.y; onY?.(y.current); } : undefined} scrollEventThrottle={32} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      refreshControl={refresh ? <RefreshControl refreshing={busy} onRefresh={() => void refresh()} tintColor={RUST} colors={[RUST]} /> : undefined}
      {...rest} style={[rest.horizontal ? { flexGrow: 0, flexShrink: 0 } : fit ? { flexGrow: 0, flexShrink: 1 } : { flex: 1 }, style]} />
  );
}

/** Back to where the customer came from; home when the app opened right here (a notification, a link). */
export function useBack() {
  const router = useRouter();
  return () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
}

/** The square button most screens start with. */
export function Back({ onPress, bg = WHITE, label = 'Back', icon = I.back, size = bg === WHITE ? 46 : 44 }: { onPress?: () => void; bg?: string; label?: string; icon?: string; size?: number }) {
  const back = useBack();
  return (
    <Tap label={label} onPress={onPress ?? back} press={0.94} style={{
      width: size, height: size, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: bg === WHITE ? 1 : 0, borderColor: LINE,
    }}>
      <Icon d={icon} s={18} w={2.4} c={bg === WHITE || bg === SAND ? INK : CREAM} />
    </Tap>
  );
}
