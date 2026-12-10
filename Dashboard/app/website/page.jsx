import DashWebsite from '@/components/DashWebsite';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Website' };
export const dynamic = 'force-dynamic';

export default async function DashWebsitePage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('website', {}, '/website');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashWebsite data={data} query={query} />
    </Screen>
  );
}
