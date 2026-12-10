import Contact from '@/components/Contact';

export const metadata = { title: 'DeepWork: contact' };

// Rendered per request: the page shows the studio's local time and opening status.
export const dynamic = 'force-dynamic';

export default function ContactPage() {
  return <Contact initialNow={Date.now()} />;
}
