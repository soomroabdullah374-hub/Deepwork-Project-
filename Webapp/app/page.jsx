import Main from '@/components/Main';
import MobileHome from '@/components/MobileHome';
import { getPublic } from '@/lib/server';
import { DEFAULT_SITE, normalizeSite } from '@/lib/site';

// What Google shows for the home page is the owner's headline and supporting line, as the dashboard's
// Website screen previews it.
export async function generateMetadata() {
  const site = normalizeSite((await getPublic('/site', 30)) || DEFAULT_SITE);
  return { title: site.hl + ' | DeepWork', description: site.sub };
}

// The design has a desktop home page (responsive down to tablets) and a dedicated phone design.
// Phones (640px and narrower) get the phone design; everything wider gets the desktop page.
export default async function HomePage() {
  // "Our phone line, the last two weeks", counted from the real calls (re-read every five minutes).
  const stats = await getPublic('/phone-stats', 300);
  return (
    <>
      <div className="dw-only-desktop">
        <Main stats={stats} />
      </div>
      <div className="dw-only-mobile">
        <MobileHome stats={stats} />
      </div>
    </>
  );
}
