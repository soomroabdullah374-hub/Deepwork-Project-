import DashCall from '@/components/DashCall';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Call detail and transcript' };
export const dynamic = 'force-dynamic';

export default async function DashCallPage({ searchParams }) {
  const query = (await searchParams) || {};
  const ref = typeof query.ref === 'string' ? query.ref : '';
  const data = await getScreen('call', { ref }, '/call' + (ref ? '?ref=' + encodeURIComponent(ref) : ''));
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashCall key={(data.call && data.call.ref) || ref} data={data} query={query} />
    </Screen>
  );
}
