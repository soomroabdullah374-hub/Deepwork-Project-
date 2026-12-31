/** The services a project can start with, under the short names the design gives them. `n`: how many of them the price is for. */
export const GROUPS: { t: string; dot: string; items: { code: string; t: string; n?: number }[] }[] = [
  { t: 'Development', dot: '#B5532F', items: [{ code: 'WEB-001', t: 'Landing Page' }, { code: 'WEB-002', t: 'Business Website' }, { code: 'WEB-003', t: 'E-commerce Store' }, { code: 'WEB-004', t: 'Web App' }] },
  { t: 'AI', dot: '#6A9BCC', items: [{ code: 'AI-001', t: 'Website Chatbot' }, { code: 'AI-002', t: 'Voice Agent' }, { code: 'AI-003', t: 'Automation' }] },
  { t: 'Data', dot: '#788C5D', items: [{ code: 'DS-001', t: 'Dashboard' }, { code: 'DS-002', t: 'Forecast' }, { code: 'DS-004', t: 'Report' }] },
  { t: 'Video and animation', dot: '#D97757', items: [{ code: 'VID-001', t: 'Reels' }, { code: 'VID-002', t: 'YouTube Edit', n: 12 }, { code: 'VID-003', t: 'Promo Video' }, { code: 'ANI-002', t: 'Logo Animation' }] },
  { t: 'Design', dot: '#5A6B44', items: [{ code: 'GFX-001', t: 'Logo and Brand Kit' }, { code: 'GFX-002', t: 'Social Media Kit' }, { code: 'GFX-003', t: 'Pitch Deck' }, { code: 'MOR-001', t: 'UI/UX Design' }] },
];
export const ITEMS = GROUPS.flatMap((g) => g.items);
/** Can the project form order this? The others have a page of their own. */
export const canStart = (code: string) => ITEMS.some((i) => i.code === code);
