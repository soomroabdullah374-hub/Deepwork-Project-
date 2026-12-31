/** What the animations at the top of the service pages play, as the design writes it. */
import type { Area } from '@/data/services';

export const STAGE: Record<Area, string> = { Development: 'Live build', AI: 'Live conversation', Data: 'Live chart', Video: 'Edit timeline', Animation: 'Motion studio', Design: 'Brand board', More: 'Live check' };

/** A page that builds itself, line by line. */
export type Build = { url: string; file: string; lines: string[]; blocks: [kind: string, label?: string, button?: string][] };
export const BUILDS: Record<string, Build> = {
  'WEB-001': { url: 'bloombakery.pk', file: 'index.jsx',
    lines: ['<Nav logo="Bloom Bakery" />', '<Hero title="Fresh bread by 7 am" />', '<Benefits items={3} />', '<EnquiryForm to="orders@" />', '<Footer phone />'],
    blocks: [['nav', 'Bloom Bakery', 'Call'], ['hero', 'Fresh bread by 7 am', 'Order now'], ['cards'], ['form', 'Ask about a custom cake', 'Send enquiry'], ['footer', '+92 21 0000 0000']] },
  'WEB-002': { url: 'citydental.pk', file: 'site.jsx',
    lines: ['<Nav pages={8} />', '<PageTabs />', '<Hero title="Family dentists since 1998" />', '<Treatments grid />', '<Contact map />'],
    blocks: [['nav', 'City Dental', 'Book'], ['tabs'], ['hero', 'Family dentists since 1998', 'Book a check-up'], ['cards'], ['footer', 'Open Mon to Sat']] },
  'WEB-003': { url: 'pagesbookshop.pk', file: 'shop.jsx',
    lines: ['<Nav cart />', '<ProductGrid items={24} />', '<Cart />', '<Checkout cod card />', '<OrderEmails />'],
    blocks: [['nav', 'Pages Bookshop', 'Cart'], ['products'], ['cart', 'Cart, 2 items', 'Rs 2,400'], ['checkout', 'Card or cash on delivery', 'Place order'], ['footer', 'Free delivery over Rs 3,000']] },
  'WEB-004': { url: 'app.yourproduct.com', file: 'app.tsx',
    lines: ['<AppShell user={me} />', '<Stats today />', '<Chart metric="orders" />', '<OrdersTable live />', '<InviteTeam />'],
    blocks: [['nav', 'YourProduct', 'Invite'], ['stats'], ['chart'], ['table'], ['footer', 'Signed in as Sara']] },
};

/** A conversation with an assistant. */
export type Talk = { title: string; sub: string; mode: string; hi: string; think: string; asks: [question: string, answer: string, source: string][] };
export const TALKS: Record<string, Talk> = {
  'AI-001': { title: 'Ask City Dental', sub: 'Answers from this website', mode: 'Website chat', think: 'Searching the website', hi: "Hi, I answer questions using City Dental's website. What would you like to know?",
    asks: [
      ['What are your opening hours?', 'We are open Monday to Saturday, 9 am to 7 pm. On Sundays we are closed, and emergency calls go to the duty dentist.', 'Contact page'],
      ['How much is a scale and polish?', 'A scale and polish is Rs 6,000 and takes about 40 minutes. New patients also have a check-up first, which is Rs 2,500.', 'Prices page'],
      ['Can I book for Saturday?', "I can't book appointments myself. I can take your name and number so reception calls you back today. Shall I?", 'Booking policy'],
    ] },
  'AI-002': { title: 'Bloom Bakery line', sub: 'Call in progress, answered by the assistant', mode: 'Phone call', think: 'Listening', hi: 'Bloom Bakery, good afternoon. How can I help?',
    asks: [
      ['Do you deliver to Gulshan?', 'Yes, we deliver to Gulshan between 11 am and 9 pm. Delivery is Rs 250. Would you like to order now?', 'Delivery areas'],
      ['Two chocolate cakes for Friday, please.', 'Two chocolate cakes for Friday. What time should they arrive, and what name is the order under?', 'Order taken'],
      ['Can I talk to someone?', "Of course. I am passing you to Amina now with a note of what we discussed, so you won't need to repeat yourself.", 'Handed to a person'],
    ] },
  'AI-003': { title: 'Order helper', sub: 'Runs whenever something arrives', mode: 'Automation run', think: 'Reading and filing', hi: 'Watching your inbox, supplier email and website form. Pick something that arrives.',
    asks: [
      ['New order email from Sara', 'Read it: 2 chocolate cakes, Friday 5 pm, cash on delivery. Added to the Orders sheet as row 42 and sent Sara a confirmation.', 'Orders sheet'],
      ['Invoice PDF from a supplier', 'Found the total, Rs 48,300, due 15 December. Saved it to Bills and set a reminder for the 13th.', 'Bills folder'],
      ['Form filled in on your website', 'Added Ali Raza as a new lead, marked from the website, and messaged your sales team.', 'Leads list'],
    ] },
  'AI-004': { title: 'Prediction console', sub: 'Trained on two years of your data', mode: 'Model in use', think: 'Scoring', hi: 'Ask the model about your customers, tickets or stock.',
    asks: [
      ['Will customer 2041 cancel this month?', 'Likely to stay, 82% sure. They ordered six times this year and last ordered nine days ago.', 'Churn model'],
      ['Sort this ticket: my parcel came broken', 'Damaged delivery, 94% sure. Sent to the returns team as high priority.', 'Ticket sorter'],
      ['How many croissants for Saturday?', 'About 180, give or take 15. December Saturdays have sold 22% more than November.', 'Demand forecast'],
    ] },
};

/** A chart that draws itself. */
export type Chart = { mode: string; title: string; pin?: string; /** ends in a forecast */ ahead?: boolean; kpis: [label: string, value: string, note: string][]; base: number; unit: 'k' | 'orders' };
export const CHARTS: Record<string, Chart> = {
  'DS-001': { mode: 'Dashboard', title: 'Daily sales', base: 150, unit: 'k',
    kpis: [['Sales', 'Rs 4.2M', '+12% on last month'], ['Orders', '1,284', '+8%'], ['Repeat buyers', '38%', '+3 points']] },
  'DS-002': { mode: 'Forecast', title: 'Orders, past and forecast', ahead: true, base: 96, unit: 'orders',
    kpis: [['Next month', '2,940 orders', 'give or take 6%'], ['Busiest day', 'Saturday', 'every week'], ['Accuracy', '91%', 'tested on last year']] },
  'DS-004': { mode: 'Report', title: 'Orders by day', pin: 'Saturdays up 38%', base: 40, unit: 'orders',
    kpis: [['Orders this year', '12,480', '+21%'], ['Best day', 'Saturday', '+38% on average'], ['Top area', 'Gulshan', '24% of orders']] },
};

/** A sheet being cleaned: field, before, after. */
export const SHEET: [field: string, before: string, after: string][] = [
  ['Name', 'sara KHAN', 'Sara Khan'],
  ['Date', '07/03/26', '7 Mar 2026'],
  ['Amount', 'Rs. 1,200/-', '1200'],
  ['City', 'khi', 'Karachi'],
  ['Phone', '0300-1234567', '+92 300 1234567'],
  ['Duplicate', 'Sara Khan (again)', 'Removed'],
];

/** A video in four clips. */
export type Film = { kind: 'reel' | 'promo' | 'pod'; clips: string[]; captions: string[]; /** seconds */ total: number };
export const FILMS: Record<string, Film> = {
  'VID-001': { kind: 'reel', clips: ['Hook', 'Product', 'Price', 'Follow'], captions: ['Wait for the cheese pull', 'Baked fresh every morning', 'Only Rs 450 this week', 'Follow for daily drops'], total: 30 },
  'VID-003': { kind: 'promo', clips: ['Opening', 'Team', 'Work', 'Logo'], captions: ['Since 1998, in Karachi', 'Forty people who care', 'Built for families', 'City Dental'], total: 90 },
  'VID-004': { kind: 'pod', clips: ['Intro', 'Guest story', 'Questions', 'Wrap-up'], captions: ['Episode 12: Starting small', 'Why we opened in a garage', 'Listener questions', 'Next week: pricing'], total: 2700 },
};
export const SCENES = [['#3A2E28', '#D97757', '#F1B49C'], ['#2F5878', '#6A9BCC', '#F1B49C'], ['#4A5A36', '#9AB07D', '#FAF9F5'], ['#5E4A7A', '#D97757', '#E6E1F0']] as const;

export const CURVES: [name: string, points: [number, number, number, number]][] = [['Smooth', [0.65, 0, 0.35, 1]], ['Bouncy', [0.34, 1.56, 0.64, 1]], ['Snappy', [0.2, 0.9, 0.1, 1]], ['Linear', [0, 0, 1, 1]]];

/** Name, background, ink, accent, soft. */
export const PALETTES = [
  ['Clay', '#FBEDE6', '#141413', '#B5532F', '#F1B49C'],
  ['Ocean', '#E4EEF7', '#14263A', '#38668F', '#9FC1E3'],
  ['Forest', '#EEF3E8', '#1E2A17', '#5A6B44', '#C9D4B8'],
  ['Plum', '#F0EBF6', '#221A2E', '#5E4A7A', '#CFC3E0'],
] as const;
export const SLIDES: [title: string, text: string, foot: string][] = [
  ['Bloom Bakery', 'Fresh bread, delivered by 7 am', 'Seed round, December 2026'],
  ['The problem', 'Offices want fresh breakfast. Bakeries open too late.', 'We asked 120 office managers. 78 said the same.'],
  ['Growth', 'Orders a month', 'Up four times in a year'],
  ['The ask', 'Rs 40M for two new ovens and three vans', 'Break even in 14 months'],
];
export const POSTS: [kind: string, text: string][] = [['Offer', '20% off this weekend'], ['New', 'Cinnamon rolls are back'], ['Quote', 'Best bread in the city'], ['Hours', 'Open 7 am to 9 pm'], ['Tip', 'Keep sourdough in cloth'], ['Event', 'Baking class, Sunday']];

/** A review that works through its list while the score climbs. */
export type Check = { mode: string; label: string; from: number; to: number; items: [what: string, found: string][] };
export const CHECKS: Record<string, Check> = {
  'MOR-001': { mode: 'Usability test', label: 'Usability score', from: 54, to: 92,
    items: [['Navigation is easy to find', 'Pass'], ['Buttons are big enough to tap', 'Fixed'], ['Text reads well on small screens', 'Pass'], ['Checkout takes under a minute', 'Fixed'], ['Works with a screen reader', 'Pass']] },
  'MOR-002': { mode: 'Search check', label: 'Search health', from: 41, to: 88,
    items: [['Pages load in under 2.5 seconds', 'Fixed'], ['Every page has a clear title', 'Fixed'], ['Images have descriptions', 'Fixed'], ['Listed on Google Maps', 'Done'], ['No broken links', 'Pass']] },
  'MOR-003': { mode: 'Monthly check', label: 'Site health', from: 76, to: 100,
    items: [['Software and plugins updated', '12 updates'], ['Backup saved', 'Today'], ['Uptime checked', '99.98%'], ['Forms tested', 'All sending'], ['Security scan', 'No issues']] },
  'MOR-004': { mode: 'Plan review', label: 'Plan confidence', from: 48, to: 85,
    items: [['Hosting fits your traffic', 'Change'], ['Database is backed up', 'Pass'], ['Payment keys kept secret', 'Fix now'], ['Costs match the plan', 'Save 30%'], ['Your team can maintain it', 'Pass']] },
};
