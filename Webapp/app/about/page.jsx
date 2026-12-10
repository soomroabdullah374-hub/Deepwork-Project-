import About from '@/components/About';

export const metadata = { title: 'DeepWork: about' };

// Rendered per request: the page shows the studio's local time and opening status.
export const dynamic = 'force-dynamic';

export default function AboutPage() {
  return <About initialNow={Date.now()} />;
}
