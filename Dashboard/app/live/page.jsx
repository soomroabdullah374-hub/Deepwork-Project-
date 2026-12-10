import DashLive from '@/components/DashLive';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Live calls' };
export const dynamic = 'force-dynamic';

export default async function DashLivePage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('live', {}, '/live');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashLive data={data} query={query} />
    </Screen>
  );
}
