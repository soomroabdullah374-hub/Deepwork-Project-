import DashInbox from '@/components/DashInbox';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Inbox' };
export const dynamic = 'force-dynamic';

export default async function DashInboxPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('inbox', {}, '/inbox');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashInbox data={data} query={query} />
    </Screen>
  );
}
