/** The case studies of the design. */
import type { ViewStyle } from 'react-native';
import type { Area } from './services';

export type Work = {
  name: string; what: string; area: Exclude<Area, 'More'>; bg: string; problem: string; made: string; services: string; time: string; fin: boolean; price: string;
  /** what to order for something like it */ codes: string[]; /** the drawing: plain shapes on the colour */ shapes: ViewStyle[];
};

const dot = (s: ViewStyle): ViewStyle => ({ aspectRatio: 1, borderRadius: 999, ...s });
const bars = (left: number[], height: number[], s: ViewStyle, last?: string) => left.map((l, k): ViewStyle => ({ left: `${l}%`, height: `${height[k]!}%`, ...s, ...(last && k === left.length - 1 ? { backgroundColor: last } : null) }));

export const WORK: Work[] = [
  { name: 'Sana\'s Bakes', what: 'Brand kit and landing page', area: 'Design', bg: '#D97757', services: 'Brand kit, landing page', time: '12 working days', fin: true, price: '$750', codes: ['GFX-001', 'WEB-001'],
    problem: 'A new bakery needed a name people remember, packaging stickers and a page for pre-orders, before opening day.', made: 'A hand-drawn wordmark, a warm three-colour palette, sticker sheets and a one-page site with a pre-order form.',
    shapes: [dot({ left: '12%', top: '16%', width: '38%', backgroundColor: '#FAF9F5' }), { right: '12%', top: '24%', width: '30%', height: 14, borderRadius: 8, backgroundColor: '#F1B49C' }, { right: '12%', top: '38%', width: '20%', height: 14, borderRadius: 8, backgroundColor: '#F1B49C' },
      { right: '12%', bottom: '14%', width: '34%', height: 52, borderRadius: 16, backgroundColor: '#1C1B19' }] },
  { name: 'City Dental', what: 'Website AI chatbot', area: 'AI', bg: '#6A9BCC', services: 'Chatbot, maintenance', time: '14 working days', fin: true, price: '$1,350', codes: ['AI-001'],
    problem: 'Reception spent hours answering the same questions about hours, prices and parking.', made: 'A chatbot trained on the clinic\'s pages that shows its source for each answer and passes bookings to reception.',
    shapes: [{ left: '8%', top: '14%', width: '56%', height: 34, borderRadius: 16, borderBottomLeftRadius: 5, backgroundColor: '#FFFFFF' }, { right: '8%', top: '42%', width: '44%', height: 34, borderRadius: 16, borderBottomRightRadius: 5, backgroundColor: '#1C1B19' },
      { left: '8%', top: '70%', width: '62%', height: 34, borderRadius: 16, borderBottomLeftRadius: 5, backgroundColor: '#FFFFFF' }] },
  { name: 'Kiran Textiles', what: 'Sales dashboard', area: 'Data', bg: '#1C1B19', services: 'Dashboard, data cleaning', time: '15 working days', fin: true, price: '$1,450', codes: ['DS-001'],
    problem: 'Sales figures lived in six spreadsheets, kept by six people, and never agreed.', made: 'One cleaned data source and a dashboard the owner checks every morning on his phone.',
    shapes: bars([12, 28, 44, 60], [30, 52, 40, 66], { bottom: '14%', width: '12%', borderRadius: 7, backgroundColor: '#788C5D' }, '#F1B49C') },
  { name: 'Noor and Ali', what: 'Wedding film and reels', area: 'Video', bg: '#3A2E28', services: 'Video edit, reel pack', time: '9 working days', fin: false, price: '$680', codes: ['VID-002', 'VID-001'],
    problem: 'Four hours of footage from three cameras, and a couple who wanted to relive the day in twelve minutes.', made: 'A twelve-minute film with a licensed score, plus five vertical reels for family to share.',
    shapes: [12, 39, 66].map((l, k): ViewStyle => ({ left: `${l}%`, top: '22%', width: '22%', height: '56%', borderRadius: 10, backgroundColor: k === 1 ? '#D97757' : '#F1B49C' })) },
  { name: 'Raast Pay', what: '2D explainer, 90 seconds', area: 'Animation', bg: '#E9D9C6', services: '2D explainer', time: '14 working days', fin: false, price: '$225', codes: ['ANI-001'],
    problem: 'A payments start-up needed shop owners to understand QR payments in under two minutes.', made: 'A 90-second illustrated explainer in English, with an Urdu voice-over version.',
    shapes: [dot({ left: '14%', top: '18%', width: '34%', backgroundColor: '#D97757' }), { left: '40%', top: '38%', width: '24%', height: '24%', borderRadius: 10, backgroundColor: '#1C1B19' }, { right: '12%', top: '20%', width: '22%', height: '60%', borderRadius: 12, backgroundColor: '#FAF9F5' }] },
  { name: 'Hikmah Books', what: 'E-commerce store', area: 'Development', bg: '#788C5D', services: 'E-commerce store', time: '21 working days', fin: true, price: '$2,400', codes: ['WEB-003'],
    problem: 'A family bookshop wanted to sell online without a monthly platform fee eating its margin.', made: 'A fast store with search, cash on delivery and order emails, handed over with a one-hour training call.',
    shapes: [10, 38, 66].map((l, k): ViewStyle => ({ left: `${l}%`, top: '18%', width: '24%', height: '64%', borderRadius: 10, backgroundColor: k === 1 ? '#EEF3E8' : '#FAF9F5' })) },
  { name: 'Mehran Motors', what: '3D product animation', area: 'Animation', bg: '#2A2925', services: '3D product animation', time: '14 working days', fin: false, price: '$900', codes: ['ANI-004'],
    problem: 'A spare-parts maker wanted buyers to see inside a gearbox without opening one.', made: 'A photoreal exploded-view animation used at trade fairs and on the product page.',
    shapes: [dot({ left: '30%', top: '18%', width: '40%', borderWidth: 10, borderColor: '#6A9BCC' }), dot({ left: '44%', top: '36%', width: '12%', backgroundColor: '#D97757' })] },
  { name: 'Ghar Tiles', what: 'AI voice agent', area: 'AI', bg: '#F1B49C', services: 'AI voice agent', time: '21 working days', fin: true, price: '$2,800', codes: ['AI-002'],
    problem: 'A tile showroom missed calls every evening, exactly when customers were free to ring.', made: 'A phone assistant that answers stock and price questions and books showroom visits.',
    shapes: [...[[12, 40, 20], [22, 28, 44], [32, 20, 60], [42, 34, 32]].map(([l, t, h]): ViewStyle => ({ left: `${l!}%`, top: `${t!}%`, width: '6%', height: `${h!}%`, borderRadius: 4, backgroundColor: '#1C1B19' })), dot({ right: '12%', top: '22%', width: '32%', backgroundColor: '#FAF9F5' })] },
  { name: 'Daastan Podcast', what: 'Podcast episode edits', area: 'Video', bg: '#5E4A7A', services: 'Podcast edit, weekly', time: '3 days each', fin: false, price: '$90 per episode', codes: ['VID-004'],
    problem: 'A storytelling podcast recorded at home and wanted it to sound like a studio.', made: 'Weekly edits with clean audio, chapter marks and a video version for YouTube.',
    shapes: [dot({ left: '14%', top: '24%', width: '30%', backgroundColor: '#D97757' }), dot({ right: '14%', top: '24%', width: '30%', backgroundColor: '#9FC1E3' })] },
];
