import './globals.css';
import SiteProvider from '@/components/site/SiteProvider';
import NoticeBar from '@/components/site/NoticeBar';
import VisitTracker from '@/components/site/VisitTracker';
import { getPublic } from '@/lib/server';

export const metadata = {
  title: 'DeepWork',
  description: 'Software, AI, data, film, animation and design. Fin takes your order while you talk.',
  icons: { icon: '/favicon.svg' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FAF9F5',
};

// Inter, JetBrains Mono and Source Serif 4: every weight used by the designs.
const FONTS =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,500;0,8..60,600;1,8..60,400&display=swap';

export default async function RootLayout({ children, modal }) {
  // What the owner published from the dashboard (re-read every 30 seconds); the design's wording if the API is down.
  const site = await getPublic('/site', 30);
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>
        <SiteProvider initial={site}>
          <NoticeBar />
          {children}
          {modal}
          <VisitTracker />
        </SiteProvider>
      </body>
    </html>
  );
}
