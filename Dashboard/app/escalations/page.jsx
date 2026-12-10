import DashEscalations from '@/components/DashEscalations';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Escalations' };
export const dynamic = 'force-dynamic';

export default async function DashEscalationsPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('escalations', {}, '/escalations');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashEscalations data={data} query={query} />
    </Screen>
  );
}
