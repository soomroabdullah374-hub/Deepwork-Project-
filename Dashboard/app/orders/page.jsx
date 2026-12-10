import DashOrders from '@/components/DashOrders';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Orders' };
export const dynamic = 'force-dynamic';

export default async function DashOrdersPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('orders', {}, '/orders');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashOrders data={data} query={query} />
    </Screen>
  );
}
