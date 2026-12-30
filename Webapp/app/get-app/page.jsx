import HomePage from '../page';
import AppDialog from '@/components/site/AppDialog';

export const metadata = { title: 'DeepWork: get the app to talk to Fin' };

// Where the QR code, the emails and the texted link lead.
export default async function GetAppPage({ searchParams }) {
  const { open, store } = await searchParams;
  return (
    <>
      <HomePage />
      <AppDialog intent="call" open={open} store={store} />
    </>
  );
}
