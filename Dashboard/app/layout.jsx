import './globals.css';
import CallDock from '@/components/CallDock';
import Toaster from '@/components/Toaster';

export const metadata = {
  title: 'DeepWork dashboard',
  description: 'Orders, calls and the Fin assistant, for the DeepWork team.',
  icons: { icon: '/favicon.svg' },
  robots: { index: false, follow: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F6F4EE',
};

// Inter, JetBrains Mono and Source Serif 4: every weight used by the designs.
const FONTS =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,500;0,8..60,600;1,8..60,400&display=swap';

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>
        {children}
        <CallDock />
        <Toaster />
      </body>
    </html>
  );
}
