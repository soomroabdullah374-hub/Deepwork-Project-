import Main from '@/components/Main';
import MobileHome from '@/components/MobileHome';

export const metadata = { title: 'DeepWork: home' };

// The design has a desktop home page (responsive down to tablets) and a dedicated phone design.
// Phones (640px and narrower) get the phone design; everything wider gets the desktop page.
export default function HomePage() {
  return (
    <>
      <div className="dw-only-desktop">
        <Main />
      </div>
      <div className="dw-only-mobile">
        <MobileHome />
      </div>
    </>
  );
}
