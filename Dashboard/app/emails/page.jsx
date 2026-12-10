import DashEmails from '@/components/DashEmails';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Email log' };
export const dynamic = 'force-dynamic';

export default async function DashEmailsPage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('emails', {}, '/emails');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashEmails data={data} query={query} />
    </Screen>
  );
}
