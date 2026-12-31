import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { pushAllowed } from '@/lib/push';
import { Tap } from './tap';
import { T } from './text';
import { BLUSH, BRICK } from './theme';

/** Shows itself only while the phone does not let the app notify, with the way to its settings. */
export function Silent({ why, r = 18 }: { why: string; /** its corners */ r?: number }) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const look = () => void pushAllowed().then((a) => setOff(a === 'no'), () => {});
    look();
    const s = AppState.addEventListener('change', (x) => { if (x === 'active') look(); }), t = setInterval(look, 4000);
    return () => { s.remove(); clearInterval(t); };
  }, []);
  if (!off) return null;
  return (
    <Tap onPress={() => void Linking.openSettings()} label="Notifications are off. Open settings" style={{ gap: 2, paddingVertical: 12, paddingHorizontal: 14, borderRadius: r, backgroundColor: BLUSH }}>
      <T s={15} w={600} c={BRICK}>Notifications are off</T>
      <T s={13} l={19} c={BRICK}>{why}</T>
    </Tap>
  );
}
