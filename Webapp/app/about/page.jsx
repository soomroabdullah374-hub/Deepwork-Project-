import About from '@/components/About';
import { getPublic } from '@/lib/server';

export const metadata = { title: 'DeepWork: about' };

// Rendered per request: the page shows the studio's local time and opening status.
export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  // "Happening now": what Fin and the team really did lately (the page refreshes it every minute)
  const feed = await getPublic('/studio-feed', 30);
  return <About initialNow={Date.now()} feed={feed} />;
}
