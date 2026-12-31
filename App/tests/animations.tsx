/**
 * Stands in for react-native-reanimated. Things stay where they are, but every animation still goes through the library's own code for phones,
 * and what it would hand to the phone is compared with what the app asked for: a phone leaves out what it cannot animate without a word.
 * `handedOver` counts what would have reached the phone.
 */
import { Component, type ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';

type Props = Record<string, unknown>;
type Manager = { update(style: object, props: Props): void; unmountCleanup(): void };
type Sent = { propKeyframes: Record<string, unknown> };
type Rule = { getNormalizedKeyframesConfig(view: string): Sent };

const real = '../node_modules/react-native-reanimated/src/';
const { CSSManager } = jest.requireActual<{ CSSManager: new (view: object, name: string) => Manager }>(real + 'css/native');
const { CSSKeyframesRuleImpl } = jest.requireActual<{ CSSKeyframesRuleImpl: new (frames: object) => Rule }>(real + 'css/native/keyframes');
jest.requireActual<{ initSvgCssSupport(): void }>(real + 'css/svg').initSvgCssSupport();
export const { cubicBezier } = jest.requireActual<{ cubicBezier: (...a: number[]) => object }>(real + 'css/easing');

export const handedOver = { count: 0 };
let views = 0;
const moving = (s: object | undefined) => !!s && ('animationName' in s || 'transitionProperty' in s);
const list = (x: unknown) => (x === undefined ? [] : [x].flat());

/** A phone moves between numbers, percentages and the lines of a path, not between other words. */
function playable(what: string, v: unknown): boolean {
  if (v === undefined || v === null || Number.isNaN(v)) return false;
  return typeof v !== 'string' || what === 'd' || v.endsWith('%');
}
/** Every step of an animation, also of what is made of parts (a shadow: its place, size and colour, each animated by itself). */
const steps = (x: unknown): unknown[] => (x && typeof x === 'object' ? ('offset' in x && 'value' in x ? [x.value] : Object.values(x).flatMap(steps)) : [x]);

function compare(css: Props, view: string) {
  for (const frames of list(css.animationName) as Record<string, Props>[]) {
    const sent = new CSSKeyframesRuleImpl(frames).getNormalizedKeyframesConfig(view).propKeyframes;
    const asked = new Set(Object.values(frames).flatMap((f) => Object.keys(f)));
    asked.delete('animationTimingFunction');
    for (const what of asked) {
      const got = what in sent ? steps(sent[what]) : [];
      if (!got.length || !got.every((v) => playable(what, v))) throw new Error(`${view}: a phone cannot animate ${what} in ${JSON.stringify(frames)}`);
    }
  }
  for (const what of list(css.transitionProperty) as string[]) {
    if (what !== 'all' && css[what] === undefined) throw new Error(`${view}: ${what} should glide but has no value`);
  }
}

function createAnimatedComponent(Child: ComponentType<Props>) {
  const name = Child.displayName ?? Child.name, view = Child === (View as unknown) ? 'RCTView' : 'RNSVG' + name;
  return class Animated extends Component<Props> {
    manager: Manager | null = null;
    check() {
      const { animatedProps, style, ...rest } = this.props;
      const inStyle = StyleSheet.flatten(style as object) as object | undefined, inProps = animatedProps as object | undefined;
      if (moving(inProps) && moving(inStyle)) throw new Error(`${name}: animations in style and in animatedProps at the same time`);
      const css = (moving(inProps) ? { ...rest, ...inProps } : inStyle ?? {}) as Props;
      if (!this.manager && !moving(css)) return;
      compare(css, `${view}$${name}`);
      this.manager ??= new CSSManager({ shadowNodeWrapper: {}, viewTag: ++views, reactViewName: view }, name);
      this.manager.update(css, this.props);
      handedOver.count++;
    }
    componentDidMount() { this.check(); }
    componentDidUpdate() { this.check(); }
    componentWillUnmount() { this.manager?.unmountCleanup(); }
    render() { const { animatedProps: _, ...rest } = this.props; return <Child {...rest} />; }
  };
}

export default { View: createAnimatedComponent(View as unknown as ComponentType<Props>), createAnimatedComponent };
