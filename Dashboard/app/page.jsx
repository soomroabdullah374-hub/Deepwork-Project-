import DashOverview from '@/components/DashOverview';
import DashMobile from '@/components/DashMobile';
import Screen from '@/components/Screen';
import { getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Overview' };
export const dynamic = 'force-dynamic';

// Desktop overview, and the design's phone version of the dashboard on small screens.
export default async function OverviewPage() {
  const [data, mobile] = await Promise.all([getScreen('overview', {}, '/'), getScreen('mobile', {}, '/')]);
  return (
    <Screen nav={data.nav} error={data.error || mobile.error}>
      <div className="dw-only-desktop">
        <DashOverview data={data} />
      </div>
      <div className="dw-only-mobile">
        <DashMobile data={mobile} />
      </div>
    </Screen>
  );
}
