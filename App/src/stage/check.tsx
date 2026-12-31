import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { A, Col, Row } from '@/ui/box';
import { EASE, run, trace } from '@/ui/motion';
import { T } from '@/ui/text';
import { BLUSH, BRICK, CLAY, GREY, INK, MINT, MOSS, PINE, SAND } from '@/ui/theme';
import type { Check as List } from './data';
import { Chips, HUSH, IN, Paper, Play, useBeats } from './parts';

const Arc = Animated.createAnimatedComponent(Path);
const ROUND = 314.16, PLUM = '#4E4566', LILAC = '#EFEBF4';
const FOUND: Record<string, [bg: string, ink: string]> = { Pass: [MINT, PINE], Done: [MINT, PINE], Fixed: [BLUSH, BRICK], Change: ['#E4EEF7', '#2F5878'], 'Fix now': ['#FBE3DF', '#9E2F1F'] };
const tone = (n: number) => (n >= 80 ? MOSS : n >= 60 ? CLAY : '#9E2F1F');

/** A review going through its list while the score climbs. */
export function Check({ d }: { d: List }) {
  const { n, again } = useBeats();
  const step = Math.min(Math.floor(n / 2), d.items.length);
  const score = (k: number) => Math.round(d.from + ((d.to - d.from) * k) / d.items.length), now = score(step), was = score(Math.max(0, step - 1));
  const arc = (v: number) => ({ strokeDashoffset: ROUND * (1 - v / 100), stroke: tone(v) });
  return (
    <Play under={<Chips list={['Run the check again']} pick={again} />}>
      <Paper style={{ flexDirection: 'row', gap: 10, padding: 12 }}>
        <Col g={4} style={{ width: 112, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={104} height={104} viewBox="0 0 120 120" role="img" aria-label={`${d.label} ${now} out of 100`}>
            <Circle cx={60} cy={60} r={50} fill="none" stroke={LILAC} strokeWidth={12} />
            <Arc d="M60 10A50 50 0 1 1 59.99 10" fill="none" strokeWidth={12} strokeLinecap="round" strokeDasharray={[ROUND]} {...arc(now)}
              animatedProps={step ? trace({ from: arc(was), to: arc(now) }, 600, { ease: EASE }) : undefined} />
          </Svg>
          <T f="serif" s={30} w={600} style={{ position: 'absolute', top: 34, fontVariant: ['tabular-nums'] }}>{String(now)}</T>
          <T s={10} c={GREY} center>{d.label}</T>
        </Col>
        <Col g={5} style={{ flex: 1, justifyContent: 'center' }}>
          <T s={11} w={700} c={PLUM}>{d.mode}</T>
          {d.items.map(([what, found], k) => {
            const on = k < step, [bg, ink] = on ? FOUND[found] ?? [LILAC, PLUM] : [SAND, HUSH];
            return (
              <A key={what} style={[{ minHeight: 20, justifyContent: 'center' }, k === step - 1 && run(IN, 300)]}>
                <Row g={6}>
                  <T s={11} c={on ? INK : HUSH} numberOfLines={1} style={{ flex: 1 }}>{what}</T>
                  <View style={{ paddingVertical: 1, paddingHorizontal: 7, borderRadius: 999, backgroundColor: bg }}><T s={9} w={700} c={ink}>{on ? found : 'Checking'}</T></View>
                </Row>
              </A>
            );
          })}
        </Col>
      </Paper>
    </Play>
  );
}
