import { useEffect, useRef, type ReactNode } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { A } from './box';
import { EASE, fade, run } from './motion';
import { useEdges } from './screen';
import { CREAM } from './theme';

const UP = { from: { transform: [{ translateY: '100%' }] }, to: { transform: [{ translateY: '0%' }] } };

/** Comes up from the bottom over the screen it is in. A tap beside it, or Android's back button, closes it. */
export function Sheet({ label, close, children }: { label: string; close: () => void; children: ReactNode }) {
  const edges = useEdges(0, 28), last = useRef(close);
  useEffect(() => { last.current = close; });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { last.current(); return true; });
    return () => back.remove();
  }, []);
  return (
    <A style={[{ position: 'absolute', inset: 0, justifyContent: 'flex-end', backgroundColor: 'rgba(20,20,19,0.45)' }, run(fade, 250)]}>
      <Pressable aria-label="Close" onPress={close} style={{ position: 'absolute', inset: 0 }} />
      <A role="dialog" aria-modal aria-label={label} style={[{ paddingTop: 22, paddingHorizontal: 18, paddingBottom: edges.bottom, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: CREAM }, run(UP, 400, { ease: EASE })]}>
        <View style={{ gap: 12 }}>{children}</View>
      </A>
    </A>
  );
}
