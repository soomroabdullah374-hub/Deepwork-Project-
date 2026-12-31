/** The studio's 28 services as the design lists them. Prices, days and availability here are only shown until the live ones arrive. */
import { useMemo } from 'react';
import { useSite, type Price } from '@/lib/site';

export type Area = 'Development' | 'AI' | 'Data' | 'Video' | 'Animation' | 'Design' | 'More';
export type Service = { code: string; name: string; area: Area; /** null: priced after a short call */ cents: number | null; /** what one is, when sold by the piece */ per: string; days: number | null; av: Price['av']; short: string; about: string };

export const AREAS: Record<Area, { name: string; long: string; tint: string; ink: string; color: string; icon: string }> = {
  Development: { name: 'Development', long: 'Development', tint: '#FBEDE6', ink: '#8A3E22', color: '#B5532F', icon: 'M16 18l6-6-6-6M8 6l-6 6 6 6' },
  AI: { name: 'AI', long: 'AI engineering', tint: '#E4EEF7', ink: '#2F5878', color: '#6A9BCC', icon: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z' },
  Data: { name: 'Data', long: 'Data science', tint: '#EEF3E8', ink: '#3F4B30', color: '#788C5D', icon: 'M3 3v18h18M7 15l4-4 3 3 5-6' },
  Video: { name: 'Video', long: 'Video editing', tint: '#FDF0EA', ink: '#8A3E22', color: '#D97757', icon: 'M23 7l-7 5 7 5zM1 5h15v14H1z' },
  Animation: { name: 'Animation', long: 'Animation', tint: '#E3ECF5', ink: '#2F5878', color: '#38668F', icon: 'M3 12h4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z' },
  Design: { name: 'Design', long: 'Graphic design', tint: '#EDF1E6', ink: '#3F4B30', color: '#5A6B44', icon: 'M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6' },
  More: { name: 'UI/UX and more', long: 'UI/UX and more', tint: '#EFEBF4', ink: '#4E4566', color: '#5E4A7A', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z' },
};
export const AREA_LIST = Object.keys(AREAS) as Area[];

export const SERVICES: Service[] = [
  { code: 'WEB-001', name: 'Landing Page', area: 'Development', cents: 45000, per: '', days: 5, av: 'available', short: 'One page that collects enquiries', about: 'One page that explains your offer and collects enquiries.' },
  { code: 'WEB-002', name: 'Business Website', area: 'Development', cents: 90000, per: '', days: 10, av: 'available', short: 'Up to eight pages you can edit', about: 'Up to eight pages with a content editor you can use yourself.' },
  { code: 'WEB-003', name: 'E-commerce Store', area: 'Development', cents: 240000, per: '', days: 21, av: 'limited', short: 'Products, cart and payments', about: 'Products, cart, payments and order emails, ready to sell.' },
  { code: 'WEB-004', name: 'Custom Web App or MVP', area: 'Development', cents: null, per: '', days: 45, av: 'limited', short: 'Your idea as a working product', about: 'Your idea built as a working product, scoped with a person first.' },
  { code: 'AI-001', name: 'Website AI Chatbot', area: 'AI', cents: 120000, per: '', days: 14, av: 'available', short: 'Answers from your own pages', about: 'Answers visitors from your own pages and documents, day and night.' },
  { code: 'AI-002', name: 'AI Voice Agent Setup', area: 'AI', cents: 280000, per: '', days: 21, av: 'limited', short: 'A phone assistant like Fin', about: 'A phone assistant like Fin for your own business line.' },
  { code: 'AI-003', name: 'AI Workflow Automation', area: 'AI', cents: 70000, per: 'workflow', days: 7, av: 'available', short: 'Removes a repetitive task', about: 'Removes a repetitive task, such as copying orders into sheets.' },
  { code: 'AI-004', name: 'Custom AI or ML', area: 'AI', cents: null, per: '', days: 30, av: 'limited', short: 'Models built on your data', about: 'Models built around your data, from classification to forecasting.' },
  { code: 'DS-001', name: 'Business Dashboard', area: 'Data', cents: 85000, per: '', days: 10, av: 'available', short: 'Key numbers on one screen', about: 'Your key numbers on one screen, refreshed automatically.' },
  { code: 'DS-002', name: 'Predictive Model', area: 'Data', cents: 150000, per: '', days: 15, av: 'available', short: 'Forecast sales or demand', about: 'Forecast sales, churn or demand from your history.' },
  { code: 'DS-003', name: 'Data Cleaning and ETL', area: 'Data', cents: 60000, per: '', days: 7, av: 'available', short: 'Messy sheets into one source', about: 'Messy spreadsheets merged into one clean, reliable source.' },
  { code: 'DS-004', name: 'Data Analysis Report', area: 'Data', cents: 35000, per: 'report', days: 5, av: 'available', short: 'A clear answer in plain words', about: 'Clear answers to a business question, written in plain words.' },
  { code: 'VID-001', name: 'Short-form Reel Pack', area: 'Video', cents: 20000, per: '5 reels', days: 4, av: 'available', short: 'Vertical clips with captions', about: 'Five vertical clips with captions, cut for social media.' },
  { code: 'VID-002', name: 'YouTube Video Edit', area: 'Video', cents: 4000, per: 'minute', days: 5, av: 'available', short: 'Cuts, colour, sound and titles', about: 'Cuts, colour, sound and titles, priced per finished minute.' },
  { code: 'VID-003', name: 'Corporate Promo Video', area: 'Video', cents: 65000, per: '', days: 10, av: 'available', short: 'A 60 to 90 second film', about: 'A 60 to 90 second film about your business, from your footage.' },
  { code: 'VID-004', name: 'Podcast Episode Edit', area: 'Video', cents: 9000, per: 'episode', days: 3, av: 'available', short: 'Clean audio and chapters', about: 'Clean audio, chapter marks and a video version for YouTube.' },
  { code: 'ANI-001', name: '2D Explainer Video', area: 'Animation', cents: 15000, per: 'minute', days: 12, av: 'available', short: 'Explain a product in motion', about: 'Illustrated motion that explains a product in under two minutes.' },
  { code: 'ANI-002', name: 'Logo Animation', area: 'Animation', cents: 15000, per: '', days: 4, av: 'available', short: 'Your logo brought to life', about: 'Your logo brought to life for intros, ads and social posts.' },
  { code: 'ANI-003', name: 'Motion Graphics Pack', area: 'Animation', cents: 40000, per: '10 items', days: 7, av: 'available', short: 'Titles and transitions', about: 'Lower thirds, transitions and titles in your brand.' },
  { code: 'ANI-004', name: '3D Product Animation', area: 'Animation', cents: 90000, per: '', days: 14, av: 'limited', short: 'A turntable of your product', about: 'A photoreal turntable or exploded view of your product.' },
  { code: 'GFX-001', name: 'Logo and Brand Kit', area: 'Design', cents: 30000, per: '', days: 7, av: 'available', short: 'Logo, colours, type and a guide', about: 'Logo, colours, type and a one-page guide to use them.' },
  { code: 'GFX-002', name: 'Social Media Kit', area: 'Design', cents: 22000, per: '12 posts', days: 5, av: 'available', short: 'Post templates for Canva', about: 'Twelve on-brand post templates you can edit in Canva.' },
  { code: 'GFX-003', name: 'Pitch Deck Design', area: 'Design', cents: 35000, per: 'deck', days: 6, av: 'available', short: 'Up to 15 clear slides', about: 'Up to 15 slides that make your numbers easy to follow.' },
  { code: 'GFX-004', name: 'Print and Packaging', area: 'Design', cents: 28000, per: '', days: 7, av: 'available', short: 'Labels, boxes and flyers', about: 'Labels, boxes, flyers and cards, ready for the printer.' },
  { code: 'MOR-001', name: 'UI/UX Design', area: 'More', cents: 60000, per: '8 screens', days: 10, av: 'available', short: 'Clickable, tested screens', about: 'Clickable app or web screens, tested for clarity and access.' },
  { code: 'MOR-002', name: 'SEO Audit', area: 'More', cents: 25000, per: 'audit', days: 5, av: 'available', short: 'Why people cannot find you', about: 'What stops people finding you, and the fixes in order.' },
  { code: 'MOR-003', name: 'Monthly Maintenance', area: 'More', cents: 15000, per: 'month', days: 3, av: 'available', short: 'Updates, backups and fixes', about: 'Updates, backups and small changes, every month.' },
  { code: 'MOR-004', name: 'Technical Consulting', area: 'More', cents: 5000, per: 'hour', days: 2, av: 'available', short: 'A senior engineer, by the hour', about: 'An hour with a senior engineer to check a plan or a stack.' },
];

/** With today's prices from the dashboard's catalogue. */
export function useServices(): Service[] {
  const { services } = useSite();
  return useMemo(() => SERVICES.map((s) => {
    const live = services.find((x) => x.code === s.code);
    return live ? { ...s, cents: live.cents, days: live.days ?? s.days, av: live.av } : s;
  }), [services]);
}
/** One from the list by its code. */
export const pick = (list: Service[], code: string) => list.find((s) => s.code === code);
