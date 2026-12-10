import DashCalls from '@/components/DashCalls';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Calls' };
export const dynamic = 'force-dynamic';

export default async function DashCallsPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('calls', {}, '/calls');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashCalls data={data} query={query} />
    </Screen>
  );
}
