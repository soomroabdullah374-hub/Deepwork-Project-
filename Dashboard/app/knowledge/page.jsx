import DashKnowledge from '@/components/DashKnowledge';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Knowledge base' };
export const dynamic = 'force-dynamic';

export default async function DashKnowledgePage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('knowledge', {}, '/knowledge');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashKnowledge data={data} query={query} />
    </Screen>
  );
}
