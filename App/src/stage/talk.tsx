import { useState } from 'react';
import { View } from 'react-native';
import { A, Col, Row } from '@/ui/box';
import { Icon, I } from '@/ui/icon';
import { run } from '@/ui/motion';
import { T } from '@/ui/text';
import { CREAM, GREY, NIGHT, PEACH, SAND, SKY } from '@/ui/theme';
import type { Talk as Script } from './data';
import { Chips, IN, Mark, Paper, Pill, Play, RULE, useBeats } from './parts';

const HOP = {
  '0%': { opacity: 0.3, transform: [{ translateY: 0 }] }, '30%': { opacity: 1, transform: [{ translateY: -3 }] },
  '60%': { opacity: 0.3, transform: [{ translateY: 0 }] }, '100%': { opacity: 0.3, transform: [{ translateY: 0 }] },
};
const BLUE = '#E4EEF7', DEEP = '#2F5878';
const FROM = { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12, alignSelf: 'flex-start', borderBottomLeftRadius: 4, backgroundColor: SAND } as const;

/** An assistant at work: it goes through its questions by itself until one is tapped. */
export function Talk({ d }: { d: Script }) {
  const { n, run: round, again } = useBeats();
  const [asked, ask] = useState(-1);
  const self = asked < 0, k = self ? Math.floor(n / 9) % d.asks.length : asked, beat = self ? n % 9 : n;
  const [q, a, source] = d.asks[k]!;
  return (
    <Play under={<Chips list={d.asks.map((x) => x[0])} on={asked} pick={(i) => { ask(i); again(); }} />}>
      <Paper>
        <Row g={8} style={{ paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: RULE }}>
          <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }}><Mark size={15} dot={PEACH} /></View>
          <Col style={{ flex: 1 }}>
            <T s={12} w={700}>{d.title}</T>
            <T s={10} c={GREY}>{d.sub}</T>
          </Col>
          <Pill t={d.mode} bg={BLUE} c={DEEP} />
        </Row>
        <Col g={6} aria-live={self ? 'off' : 'polite'} style={{ flex: 1, justifyContent: 'flex-end', paddingVertical: 8, paddingHorizontal: 10, overflow: 'hidden' }}>
          {beat < 1 && <View style={[FROM, { maxWidth: '92%' }]}><T s={11} l={16}>{d.hi}</T></View>}
          {beat >= 1 && (
            <A key={`${round}q`} style={[{ alignSelf: 'flex-end', maxWidth: '86%', paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12, borderBottomRightRadius: 4, backgroundColor: NIGHT }, run(IN, 350)]}>
              <T s={11} l={16} c={CREAM}>{q}</T>
            </A>
          )}
          {beat >= 2 && beat < 4 && (
            <Row g={6} style={{ alignSelf: 'flex-start', paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12, backgroundColor: SAND }}>
              {[0, 150, 300].map((delay) => <A key={delay} style={[{ width: 5, height: 5, borderRadius: 3, backgroundColor: SKY }, run(HOP, 1000, { loop: true, delay })]} />)}
              <T s={11} c={GREY}>{d.think}</T>
            </Row>
          )}
          {beat >= 4 && (
            <A key={`${round}a`} style={[FROM, { maxWidth: '96%' }, run(IN, 350)]}>
              <T s={11} l={16}>{a}</T>
              <Row g={4} style={{ alignSelf: 'flex-start', marginTop: 5, paddingVertical: 2, paddingHorizontal: 7, borderRadius: 999, backgroundColor: BLUE }}>
                <Icon d={I.check} s={9} w={3} c={DEEP} />
                <T s={9} l={16} w={700} c={DEEP}>{source}</T>
              </Row>
            </A>
          )}
        </Col>
      </Paper>
    </Play>
  );
}
