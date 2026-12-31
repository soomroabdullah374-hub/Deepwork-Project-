import { use, useEffect, useRef, type ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, Pressable } from 'react-native';
import { A } from './box';
import { Above } from './keyboard';
import { EASE, fade, rise, run } from './motion';
import { Scroll, useEdges } from './screen';
import { CREAM } from './theme';

const UP = { from: { transform: [{ translateY: '100%' }] }, to: { transform: [{ translateY: '0%' }] } }, IN = rise(40);

/** Comes up from the bottom over the screen it is in. A tap beside it, or Android's back button, closes it. `bare`: a tall one that brings its own picture, edges and scrolling. */
export function Sheet({ label, close, bare = false, children }: { label: string; close: () => void; bare?: boolean; children: ReactNode }) {
  const edges = useEdges(0, 28), last = useRef(close);
  useEffect(() => { last.current = close; });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { last.current(); return true; });
    return () => back.remove();
  }, []);
  return (
    <A style={[{ position: 'absolute', inset: 0, backgroundColor: 'rgba(20,20,19,0.45)' }, run(fade, 250)]}>
      <Pressable aria-label="Close" onPress={close} style={{ position: 'absolute', inset: 0 }} />
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" keyboardVerticalOffset={use(Above)} style={{ flex: 1, justifyContent: 'flex-end' }}>
        {bare ? (
          <A role="dialog" aria-modal aria-label={label} style={[{ maxHeight: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden', backgroundColor: CREAM }, run(IN, 400, { ease: EASE })]}>{children}</A>
        ) : (
          <A role="dialog" aria-modal aria-label={label} style={[{ maxHeight: '92%', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', backgroundColor: CREAM }, run(UP, 400, { ease: EASE })]}>
            <Scroll fit fields bounces={false} contentContainerStyle={{ gap: 12, paddingTop: 22, paddingHorizontal: 18, paddingBottom: edges.bottom }}>{children}</Scroll>
          </A>
        )}
      </KeyboardAvoidingView>
    </A>
  );
}
