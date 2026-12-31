/** The design's colours and fonts. */
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';

export const INK = '#141413';
export const NIGHT = '#1C1B19';
export const COAL = '#262521';
export const EDGE = '#33312C';
export const CREAM = '#FAF9F5';
export const SAND = '#F3F1EA';
export const LINE = '#E8E6DC';
export const RIM = '#D1CFC5';
export const GREY = '#5E5D59';
export const PALE = '#A8A69D';
export const MIST = '#C9C7BE';
export const CLAY = '#D97757';
export const RUST = '#B5532F';
export const BRICK = '#8A3E22';
export const PEACH = '#F1B49C';
export const BLUSH = '#FBEDE6';
export const OAT = '#E9D9C6';
export const MOSS = '#5A6B44';
export const PINE = '#3F4B30';
export const LEAF = '#9AB07D';
export const MINT = '#EEF3E8';
export const SKY = '#6A9BCC';
export const WHITE = '#FFFFFF';

export const FONTS = {
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, JetBrainsMono_500Medium,
  // Source Serif 4 changes its drawing with its size: one cut for text and three for headings (see README)
  'SourceSerif4Text-Medium': require('@/assets/fonts/SourceSerif4Text-Medium.ttf'),
  'SourceSerif4Text-SemiBold': require('@/assets/fonts/SourceSerif4Text-SemiBold.ttf'),
  'SourceSerif4Title-Medium': require('@/assets/fonts/SourceSerif4Title-Medium.ttf'),
  'SourceSerif4Title-SemiBold': require('@/assets/fonts/SourceSerif4Title-SemiBold.ttf'),
  'SourceSerif4Display-Medium': require('@/assets/fonts/SourceSerif4Display-Medium.ttf'),
  'SourceSerif4Display-SemiBold': require('@/assets/fonts/SourceSerif4Display-SemiBold.ttf'),
  'SourceSerif4Large-Medium': require('@/assets/fonts/SourceSerif4Large-Medium.ttf'),
  'SourceSerif4Large-SemiBold': require('@/assets/fonts/SourceSerif4Large-SemiBold.ttf'),
};

export type Weight = 400 | 500 | 600 | 700;
export type Face = 'sans' | 'serif' | 'mono';

const SANS: Record<Weight, string> = { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold', 700: 'Inter_700Bold' };

export function font(face: Face, weight: Weight, size: number): string {
  if (face === 'serif') return `SourceSerif4${size > 32 ? 'Large' : size > 26 ? 'Display' : size > 20 ? 'Title' : 'Text'}-${weight >= 600 ? 'SemiBold' : 'Medium'}`;
  return face === 'mono' ? 'JetBrainsMono_500Medium' : SANS[weight];
}
