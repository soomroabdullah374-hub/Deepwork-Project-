import { A } from './box';
import { EASE, glide } from './motion';
import { Tap } from './tap';
import { MOSS, RIM, WHITE } from './theme';

export function Switch({ on, flip, label }: { on: boolean; flip: () => void; label: string }) {
  return (
    <Tap role="switch" aria-checked={on} label={label} onPress={flip} press={1} hitSlop={10} style={{ width: 52, height: 32 }}>
      <A style={[{ width: 52, height: 32, borderRadius: 16, backgroundColor: on ? MOSS : RIM }, glide('backgroundColor', 250)]}>
        <A style={[{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 26, height: 26, borderRadius: 13, backgroundColor: WHITE, boxShadow: '0 1px 3px rgba(20,20,19,0.25)' }, glide('left', 250, EASE)]} />
      </A>
    </Tap>
  );
}
