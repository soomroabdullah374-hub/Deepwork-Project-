/** Room for the keyboard. Android draws the app behind it like iOS does, so both need it. */
import { createContext, use, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, TextInput } from 'react-native';
import type { Scroller } from './screen';

/** Is the keyboard up? */
export function useKeyboard(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const a = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true));
    const b = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return up;
}

/** The height of what the app shows over its screens (the line of a running call). */
export const Above = createContext(0);

/** What is inside stays above the keyboard. */
export function AboveKeyboard({ children }: { children: ReactNode }) {
  return <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={use(Above)} style={{ flex: 1 }}>{children}</KeyboardAvoidingView>;
}

/** Scrolls the field that is being typed in into view once the keyboard is up. Gives back what the scroller has to report. */
export function useFieldInView(box: RefObject<Scroller | null>, on: boolean) {
  const y = useRef(0);
  useEffect(() => {
    if (!on || Platform.OS === 'web') return;
    let late: ReturnType<typeof setTimeout> | undefined;
    const up = Keyboard.addListener('keyboardDidShow', () => {
      late = setTimeout(() => {   // after the screen made room
        const field = TextInput.State.currentlyFocusedInput(), scroller = box.current?.getNativeScrollRef();
        if (!field || !scroller) return;
        scroller.measureInWindow((_x, top, _w, height) => field.measureInWindow((_x2, t, _w2, h) => {
          const under = t + h + 24 - (top + height), over = top + 12 - t;
          if (under > 0) box.current?.scrollTo({ y: y.current + under, animated: true });
          else if (over > 0) box.current?.scrollTo({ y: Math.max(0, y.current - over), animated: true });
        }));
      }, 90);
    });
    return () => { clearTimeout(late); up.remove(); };
  }, [box, on]);
  return y;
}
