import type { ReactNode } from 'react';
import { ActivityIndicator, type StyleProp, type ViewStyle } from 'react-native';
import type { Href } from 'expo-router';
import { Icon } from './icon';
import { Tap } from './tap';
import { T } from './text';
import { CLAY, NIGHT, PEACH, type Weight } from './theme';

type Props = {
  t: string;
  onPress?: () => void;
  to?: Href;
  /** height, corner, background, letters, size, weight, border */
  h?: number; r?: number; bg?: string; c?: string; s?: number; w?: Weight; line?: string;
  /** an icon in front: its path, size and line width */ icon?: string; is?: number; iw?: number;
  /** anything else in front */ before?: ReactNode; /** the icon comes after the words */ after?: boolean;
  busy?: boolean; off?: boolean; /** not ready yet, but a tap says why */ idle?: boolean; label?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ t, onPress, to, h = 52, r = 16, bg = CLAY, c = NIGHT, s = 16, w = 700, line, icon, is = 16, iw = 2.4, before, after = false, busy = false, off = false, idle = false, label, style }: Props) {
  const sign = icon ? <Icon d={icon} s={is} w={iw} c={c} /> : null;
  return (
    <Tap to={to} onPress={onPress} label={label ?? t} disabled={busy || off} aria-busy={busy} aria-disabled={off || idle}
      style={[{
        minHeight: h, borderRadius: r, backgroundColor: bg, borderWidth: line ? 1 : 0, borderColor: line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: 8, paddingHorizontal: 14, opacity: off ? 0.5 : 1,
      }, style]}>
      {busy ? <ActivityIndicator size="small" color={c} /> : before ?? (after ? null : sign)}
      <T s={s} w={w} c={c} center style={{ flexShrink: 1 }}>{t}</T>
      {after && sign}
    </Tap>
  );
}

/** Words that can be tapped. */
export function Link({ t, onPress, to, c = PEACH, s = 15, w = 600, line = false, off = false, style }: {
  t: string; onPress?: () => void; to?: Href; c?: string; s?: number; w?: Weight; /** underlined */ line?: boolean; off?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap to={to} onPress={onPress} label={t} disabled={off} style={[{ minHeight: 44, justifyContent: 'center', alignSelf: 'center', opacity: off ? 0.6 : 1 }, style]}>
      <T s={s} w={w} c={c} style={line && { textDecorationLine: 'underline' }}>{t}</T>
    </Tap>
  );
}
