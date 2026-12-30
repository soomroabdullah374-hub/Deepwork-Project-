/*
 * Maps the design's screen files ("Pricing.dc.html") to real URLs.
 * The website and the dashboard are two apps; links between them use the public URLs below.
 */
export const CURRENT_APP = 'site';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const DASHBOARD_URL = (process.env.NEXT_PUBLIC_DASHBOARD_URL || 'http://localhost:3001').replace(/\/$/, '');

/** The 28 service pages, in the design's order (the index is the ServiceDetail "svc" prop). */
export const SERVICES = [
  { file: 'SvcLandingPage', slug: 'landing-page', title: 'Landing Page' },
  { file: 'SvcBusinessWebsite', slug: 'business-website', title: 'Business Website' },
  { file: 'SvcEcommerceStore', slug: 'e-commerce-store', title: 'E-commerce Store' },
  { file: 'SvcCustomWebApporMVP', slug: 'custom-web-app-or-mvp', title: 'Custom Web App or MVP' },
  { file: 'SvcWebsiteAIChatbot', slug: 'website-ai-chatbot', title: 'Website AI Chatbot' },
  { file: 'SvcAIVoiceAgentSetup', slug: 'ai-voice-agent-setup', title: 'AI Voice Agent Setup' },
  { file: 'SvcAIWorkflowAutomation', slug: 'ai-workflow-automation', title: 'AI Workflow Automation' },
  { file: 'SvcCustomAIorML', slug: 'custom-ai-or-ml', title: 'Custom AI or ML' },
  { file: 'SvcBusinessDashboard', slug: 'business-dashboard', title: 'Business Dashboard' },
  { file: 'SvcPredictiveModel', slug: 'predictive-model', title: 'Predictive Model' },
  { file: 'SvcDataCleaningandETL', slug: 'data-cleaning-and-etl', title: 'Data Cleaning and ETL' },
  { file: 'SvcDataAnalysisReport', slug: 'data-analysis-report', title: 'Data Analysis Report' },
  { file: 'SvcShortformReelPack', slug: 'short-form-reel-pack', title: 'Short-form Reel Pack' },
  { file: 'SvcYouTubeVideoEdit', slug: 'youtube-video-edit', title: 'YouTube Video Edit' },
  { file: 'SvcCorporatePromoVideo', slug: 'corporate-promo-video', title: 'Corporate Promo Video' },
  { file: 'SvcPodcastEpisodeEdit', slug: 'podcast-episode-edit', title: 'Podcast Episode Edit' },
  { file: 'Svc2DExplainerVideo', slug: '2d-explainer-video', title: '2D Explainer Video' },
  { file: 'SvcLogoAnimation', slug: 'logo-animation', title: 'Logo Animation' },
  { file: 'SvcMotionGraphicsPack', slug: 'motion-graphics-pack', title: 'Motion Graphics Pack' },
  { file: 'Svc3DProductAnimation', slug: '3d-product-animation', title: '3D Product Animation' },
  { file: 'SvcLogoandBrandKit', slug: 'logo-and-brand-kit', title: 'Logo and Brand Kit' },
  { file: 'SvcSocialMediaKit', slug: 'social-media-kit', title: 'Social Media Kit' },
  { file: 'SvcPitchDeckDesign', slug: 'pitch-deck-design', title: 'Pitch Deck Design' },
  { file: 'SvcPrintandPackaging', slug: 'print-and-packaging', title: 'Print and Packaging' },
  { file: 'SvcUIUXDesign', slug: 'ui-ux-design', title: 'UI/UX Design' },
  { file: 'SvcSEOAudit', slug: 'seo-audit', title: 'SEO Audit' },
  { file: 'SvcMonthlyMaintenance', slug: 'monthly-maintenance', title: 'Monthly Maintenance' },
  { file: 'SvcTechnicalConsulting', slug: 'technical-consulting', title: 'Technical Consulting' },
];

const PAGES = {
  Main: ['site', '/'],
  MobileHome: ['site', '/'],
  Services: ['site', '/services'],
  ServiceDetail: ['site', '/services'],
  Pricing: ['site', '/pricing'],
  Work: ['site', '/work'],
  About: ['site', '/about'],
  Contact: ['site', '/contact'],
  Request: ['site', '/start-a-project'],
  TrackOrder: ['site', '/track-order'],
  Callback: ['site', '/callback'],
  GetApp: ['site', '/get-app'],
  GetAppMobile: ['site', '/get-app'],
  GetAppMobileCallback: ['site', '/callback'],
  States: ['site', '/'],
  DashLogin: ['dashboard', '/login'],
  DashOverview: ['dashboard', '/'],
  DashMobile: ['dashboard', '/'],
  DashOrders: ['dashboard', '/orders'],
  DashCalls: ['dashboard', '/calls'],
  DashCall: ['dashboard', '/call'],
  DashLive: ['dashboard', '/live'],
  DashEscalations: ['dashboard', '/escalations'],
  DashInbox: ['dashboard', '/inbox'],
  DashKnowledge: ['dashboard', '/knowledge'],
  DashCatalogue: ['dashboard', '/catalogue'],
  DashAgent: ['dashboard', '/agent'],
  DashWebsite: ['dashboard', '/website'],
  DashAnalytics: ['dashboard', '/analytics'],
  DashEmails: ['dashboard', '/emails'],
  DashSettings: ['dashboard', '/settings'],
};
for (const s of SERVICES) PAGES[s.file] = ['site', '/services/' + s.slug];

/** The URL of a design screen, e.g. pageUrl('Pricing') -> '/pricing'. */
export function pageUrl(name) {
  const p = PAGES[name];
  if (!p) return null;
  const [app, route] = p;
  if (app === CURRENT_APP) return route;
  return (app === 'site' ? SITE_URL : DASHBOARD_URL) + route;
}

/**
 * Resolve an href from the design. Returns { href, internal } where internal means a client-side
 * route in this app (rendered with next/link).
 */
export function resolveHref(href) {
  if (href == null || href === '') return null;
  const s = String(href);
  const m = /^\/?([A-Za-z0-9_]+)\.dc\.html([?#].*)?$/.exec(s);
  if (!m) return { href: s, internal: /^\/(?!\/)/.test(s) };
  const p = PAGES[m[1]];
  if (!p) return { href: '/', internal: true };
  const [app, route] = p;
  let suffix = m[2] || '';
  if (suffix.startsWith('?') && route.includes('?')) suffix = '&' + suffix.slice(1);
  if (app === CURRENT_APP) return { href: route + suffix, internal: true };
  return { href: (app === 'site' ? SITE_URL : DASHBOARD_URL) + route + suffix, internal: false };
}
