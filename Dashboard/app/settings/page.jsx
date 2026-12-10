import DashSettings from '@/components/DashSettings';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Settings' };
export const dynamic = 'force-dynamic';

export default async function DashSettingsPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('settings', {}, '/settings');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashSettings data={data} query={query} />
    </Screen>
  );
}
