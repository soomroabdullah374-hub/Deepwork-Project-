import DashCatalogue from '@/components/DashCatalogue';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Catalogue' };
export const dynamic = 'force-dynamic';

export default async function DashCataloguePage({ searchParams }) {
  const query = (await searchParams) || {};
  const data = await getScreen('catalogue', {}, '/catalogue');
  return (
    <Screen nav={data.nav} error={data.error}>
      <DashCatalogue data={data} query={query} />
    </Screen>
  );
}
