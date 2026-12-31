/**
 * The design's keyframes, written the same way for phones and the browser (Reanimated runs them natively).
 * Everything stands still for people who ask their phone for less motion, as in the design.
 */
import { AccessibilityInfo, type ViewStyle } from 'react-native';
import { cubicBezier } from 'react-native-reanimated';

export const EASE = cubicBezier(0.2, 0.8, 0.2, 1);
export type Curve = typeof EASE | 'linear' | 'ease' | 'ease-in-out' | 'ease-out' | 'ease-in' | 'step-end';

let still = false;
export const isStill = () => still;

export async function readMotionSetting() {
  try { still = await AccessibilityInfo.isReduceMotionEnabled(); } catch { still = false; }
}

export type Frames = Record<string, object>;
type Options = { delay?: number; ease?: Curve; loop?: boolean; keep?: boolean; back?: boolean };

/** `animation: <frames> <ms> <ease> <delay> both` or, with loop, `infinite`. */
export function run(frames: Frames, ms: number, { delay = 0, ease = 'ease', loop = false, keep = !loop, back = false }: Options = {}): ViewStyle {
  if (still) return (keep && 'to' in frames ? frames.to : {}) as ViewStyle;
  return {
    animationName: frames, animationDuration: ms, animationTimingFunction: ease, animationDelay: delay,
    animationIterationCount: loop ? 'infinite' : 1, animationFillMode: keep ? 'both' : 'none', animationDirection: back ? 'alternate' : 'normal',
  } as ViewStyle;
}

/** The same for a shape inside a drawing. It goes in `animatedProps`; the shape's own props must be its finished look. */
export const trace = (frames: Frames, ms: number, options?: Options): object | undefined => (still ? undefined : run(frames, ms, options));

/** `transition: <what> <ms> <ease>` */
export function glide(what: string | string[], ms: number, ease: Curve = 'ease'): ViewStyle {
  if (still) return {};
  return { transitionProperty: what, transitionDuration: ms, transitionTimingFunction: ease } as ViewStyle;
}

export const rise = (y = 14): Frames => ({ from: { opacity: 0, transform: [{ translateY: y }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } });
export const slide = (x = 40): Frames => ({ from: { opacity: 0, transform: [{ translateX: x }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } });
export const fade: Frames = { from: { opacity: 0 }, to: { opacity: 1 } };
export const spin: Frames = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
export const ripple = (from = 0.7, to = 1.9, opacity = 0.6): Frames => ({
  '0%': { transform: [{ scale: from }], opacity }, '100%': { transform: [{ scale: to }], opacity: 0 },
});
/** Bars of a sound meter. */
export const bar = (low = 0.2): Frames => ({
  '0%': { transform: [{ scaleY: low }] }, '50%': { transform: [{ scaleY: 1 }] }, '100%': { transform: [{ scaleY: low }] },
});
export const blink = (low = 0.3): Frames => ({ '0%': { opacity: 1 }, '50%': { opacity: low }, '100%': { opacity: 1 } });
export const pop: Frames = { '0%': { transform: [{ scale: 0 }] }, '65%': { transform: [{ scale: 1.35 }] }, '100%': { transform: [{ scale: 1 }] } };
