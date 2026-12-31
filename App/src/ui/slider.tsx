import { useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import { A } from './box';
import { EASE, glide } from './motion';
import { RUST } from './theme';

const THUMB = 16, EDGE = 2;

/** A few steps to slide between or tap on. `set` is called once, when the finger lets go. */
export function Slider({ value, words, label, show, set }: { value: number; /** what each step is called */ words: string[]; label: string; /** while it moves */ show: (v: number) => void; set: (v: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const wide = useRef(0), from = useRef(0), slid = useRef(false), at = held ?? value, last = words.length - 1;
  const step = (e: GestureResponderEvent) => Math.min(last, Math.max(0, Math.round(((e.nativeEvent.locationX - EDGE - THUMB / 2) / Math.max(1, wide.current - EDGE * 2 - THUMB)) * last)));
  const hold = (v: number) => { if (v === held) return; setHeld(v); show(v); };
  const done = (v: number) => { setHeld(null); if (v === value) show(v); else set(v); };
  const nudge = (by: number) => { const v = Math.min(last, Math.max(0, value + by)); if (v !== value) set(v); };
  return (
    <View accessible role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={words[at]}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      onLayout={(e) => { wide.current = e.nativeEvent.layout.width; }} hitSlop={{ top: 8, bottom: 8 }}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => !slid.current}
      onResponderGrant={(e) => { from.current = e.nativeEvent.pageX; slid.current = false; }}
      onResponderMove={(e) => { if (!slid.current && Math.abs(e.nativeEvent.pageX - from.current) < 5) return; slid.current = true; hold(step(e)); }}
      onResponderRelease={(e) => done(step(e))}
      onResponderTerminate={() => done(slid.current ? at : value)}          // the page was scrolled instead
      style={{ height: 28, marginVertical: 2, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: THUMB, marginLeft: EDGE, justifyContent: 'center' }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: '#EFEFEF', borderWidth: 1, borderColor: '#B2B2B2' }} />
        <A style={[{ position: 'absolute', left: 0, height: 8, borderRadius: 4, backgroundColor: RUST, width: `${(at / last) * 100}%` }, glide('width', 200, EASE)]} />
        <View style={{ position: 'absolute', left: 0, right: THUMB, height: THUMB }}>
          <A style={[{ position: 'absolute', left: `${(at / last) * 100}%`, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: RUST }, glide('left', 200, EASE)]} />
        </View>
      </View>
    </View>
  );
}
