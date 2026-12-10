import DashAnalytics from '@/components/DashAnalytics';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Analytics' };
export const dynamic = 'force-dynamic';

export default async function DashAnalyticsPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('analytics', {}, '/analytics');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashAnalytics data={data} query={query} />
    </Screen>
  );
}
