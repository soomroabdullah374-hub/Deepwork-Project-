import { View } from 'react-native';
import { A, Row } from '@/ui/box';
import { run } from '@/ui/motion';
import { T } from '@/ui/text';
import { GREY, MINT, PINE, SAND } from '@/ui/theme';
import { SHEET } from './data';
import { Chips, HUSH, IN, Paper, Pill, Play, RULE, useBeats } from './parts';

const DONE = '#B9B7AE';

/** A messy sheet being put right, one row after the other. */
export function Clean() {
  const { n, again } = useBeats();
  const fixed = Math.min(Math.floor((n % (SHEET.length * 2 + 5)) / 2), SHEET.length);
  return (
    <Play under={<Chips list={['Run the clean again']} pick={again} />}>
      <Paper style={{ padding: 10 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <T s={12} w={700}>Cleaning your sheet</T>
          <Pill t={`${fixed} of ${SHEET.length} fixed`} />
        </Row>
        <Row g={8} style={{ paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: RULE }}>
          {['Field', 'Before', 'After'].map((t, k) => <T key={t} s={10} w={600} c={HUSH} style={k ? { flex: 1 } : { width: 62 }}>{t}</T>)}
        </Row>
        {SHEET.map(([field, before, after], k) => {
          const ok = k < fixed, now = k === fixed - 1;
          return (
            <A key={field} style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22, borderBottomWidth: 1, borderBottomColor: SAND }, now && { backgroundColor: MINT }, now && run(IN, 300)]}>
              <T s={10} c={GREY} style={{ width: 62 }}>{field}</T>
              <View style={{ flex: 1 }}><T f="mono" s={10} c={ok ? DONE : '#9E2F1F'} numberOfLines={1} style={ok && { textDecorationLine: 'line-through' }}>{before}</T></View>
              <T s={10} w={600} c={ok ? PINE : DONE} numberOfLines={1} style={{ flex: 1 }}>{ok ? after : '…'}</T>
            </A>
          );
        })}
      </Paper>
    </Play>
  );
}
