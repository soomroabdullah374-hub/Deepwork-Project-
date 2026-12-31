/** The animated head of a service's page: every area has its own kind, every service its own content. */
import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AREAS, type Service } from '@/data/services';
import { A } from '@/ui/box';
import { run } from '@/ui/motion';
import { Back } from '@/ui/screen';
import { T } from '@/ui/text';
import { LEAF, NIGHT } from '@/ui/theme';
import { Board } from './board';
import { Build } from './build';
import { Chart } from './chart';
import { Check } from './check';
import { Clean } from './clean';
import { Curve } from './curve';
import { BUILDS, CHARTS, CHECKS, FILMS, STAGE, TALKS } from './data';
import { Edit, Reel, Wide } from './film';
import { Talk } from './talk';

const LIVE = { '0%': { boxShadow: '0 0 0 0px rgba(154,176,125,0.6)' }, '100%': { boxShadow: '0 0 0 7px rgba(154,176,125,0)' } };

function Show({ code }: { code: string }) {
  if (BUILDS[code]) return <Build d={BUILDS[code]} />;
  if (TALKS[code]) return <Talk d={TALKS[code]} />;
  if (CHARTS[code]) return <Chart d={CHARTS[code]} seed={7 + Number(code.slice(-1))} />;
  if (FILMS[code]) return FILMS[code].kind === 'reel' ? <Reel d={FILMS[code]} /> : <Wide d={FILMS[code]} />;
  if (CHECKS[code]) return <Check d={CHECKS[code]} />;
  switch (code) {
    case 'DS-003': return <Clean />;
    case 'VID-002': return <Edit />;
    case 'ANI-001': return <Curve actor="walk" />;
    case 'ANI-002': return <Curve actor="logo" />;
    case 'ANI-003': return <Curve actor="strip" />;
    case 'ANI-004': return <Curve actor="turn" />;
    case 'GFX-002': return <Board kind="posts" />;
    case 'GFX-003': return <Board kind="deck" />;
    case 'GFX-004': return <Board kind="print" />;
    default: return <Board kind="brand" />;
  }
}

/** `top`: where its first button starts, clear of the phone's clock. */
export function Stage({ s, top }: { s: Service; top: number }) {
  const id = 'glow' + useId().replace(/\W/g, ''), color = AREAS[s.area].color;
  return (
    <View style={{ height: top + 304, paddingTop: top + 54, backgroundColor: NIGHT, overflow: 'hidden' }}>
      <Svg width={360} height={360} aria-hidden style={{ position: 'absolute', right: -120, top: top - 94 }}>
        <Defs><RadialGradient id={id} cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={color} stopOpacity={0.333} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
        <Rect width={360} height={360} fill={`url(#${id})`} />
      </Svg>
      <Show code={s.code} />
      <View style={{ position: 'absolute', left: 16, top }}><Back label="Back to services" bg="rgba(250,249,245,0.14)" /></View>
      <View style={{ position: 'absolute', right: 16, top: top + 8, flexDirection: 'row', alignItems: 'center', gap: 7, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#2A2925' }}>
        <A style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: LEAF }, run(LIVE, 1600, { ease: 'ease-out', loop: true })]} />
        <T s={12} w={600} c="#E6E1D6">{STAGE[s.area]}</T>
      </View>
    </View>
  );
}
