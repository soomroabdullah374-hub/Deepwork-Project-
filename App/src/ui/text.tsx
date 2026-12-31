import { createContext, useContext, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, Text, TextInput, type StyleProp, type TextInputProps, type TextProps, type TextStyle } from 'react-native';
import { prices, urdu } from '@/lib/words';
import { INK, font, type Face, type Weight } from './theme';

type Look = {
  /** size */ s?: number;
  /** weight */ w?: Weight;
  /** colour */ c?: string;
  /** line height */ l?: number;
  /** typeface */ f?: Face;
  /** letter spacing in em, as the design writes it */ ls?: number;
  center?: boolean;
};

/** What the text around says, for words inside it that only change one thing. */
const Around = createContext<{ s: number; w: Weight; f: Face } | null>(null);

// Android adds room above and below a font's letters that browsers and iPhones do not
const PLAIN = Platform.OS === 'android' ? { includeFontPadding: false } : null;

export type TProps = Look & Omit<TextProps, 'style'> & { style?: StyleProp<TextStyle>; children?: ReactNode };

export function T({ s, w, c, l, f, ls, center, style, children, ...rest }: TProps) {
  const up = useContext(Around);
  const size = s ?? up?.s ?? 14, weight = w ?? up?.w ?? 400, face = f ?? up?.f ?? 'sans';
  const own: { -readonly [K in keyof TextStyle]: TextStyle[K] } = { fontFamily: font(face, weight, size) };
  if (!up || s) own.fontSize = size;
  if (c || !up) own.color = c ?? INK;
  if (l) own.lineHeight = l;
  if (ls) own.letterSpacing = ls * size;
  if (center) own.textAlign = 'center';
  return (
    <Around.Provider value={{ s: size, w: weight, f: face }}>
      <Text maxFontSizeMultiplier={1.3} {...rest} style={[PLAIN, own, style]}>{children}</Text>
    </Around.Provider>
  );
}

/** A paragraph that somebody wrote or said. Urdu starts on the right, and its letters need taller lines. */
export function Words({ t, l, style, ...look }: Omit<TProps, 'children'> & { t: string }) {
  const right = urdu(t);
  return <T l={right && l ? Math.round(l * 1.35) : l} style={[right && { writingDirection: 'rtl', textAlign: 'right' }, style]} {...look}>{right ? prices(t) : t}</T>;
}

/** A heading: the design sets nearly all of them in the serif. */
export function H(p: TProps) {
  return <T role="heading" f="serif" w={500} {...p} />;
}

export type Input = ComponentRef<typeof TextInput>;
export type FieldProps = Look & Omit<TextInputProps, 'style' | 'ref'> & { style?: StyleProp<TextStyle>; ref?: Ref<Input> };

export function Field({ s = 16, w = 400, c = INK, f = 'sans', style, ...rest }: FieldProps) {
  return (
    <TextInput maxFontSizeMultiplier={1.3} placeholderTextColor="#8D8B83" {...rest}
      style={[styles.field, PLAIN, { fontFamily: font(f, w, s), fontSize: s, color: c }, style]} />
  );
}

const styles = StyleSheet.create({
  field: { minWidth: 0, padding: 0, margin: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
});
