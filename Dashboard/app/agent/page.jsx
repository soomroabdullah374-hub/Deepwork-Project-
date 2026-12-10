import DashAgent from '@/components/DashAgent';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Agent' };
export const dynamic = 'force-dynamic';

export default async function DashAgentPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('agent', {}, '/agent');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashAgent data={data} query={query} />
    </Screen>
  );
}
