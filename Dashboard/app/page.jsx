import DashOverview from '@/components/DashOverview';
import DashMobile from '@/components/DashMobile';

export const metadata = { title: 'Dashboard: Overview' };

// Desktop overview, and the design's phone version of the dashboard on small screens.
export default function OverviewPage() {
  return (
    <>
      <div className="dw-only-desktop">
        <DashOverview />
      </div>
      <div className="dw-only-mobile">
        <DashMobile />
      </div>
    </>
  );
}
