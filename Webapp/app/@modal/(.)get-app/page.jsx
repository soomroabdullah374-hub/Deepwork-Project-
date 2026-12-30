import AppDialog from '@/components/site/AppDialog';

export default async function GetAppOverPage({ searchParams }) {
  const { open, store } = await searchParams;
  return <AppDialog over intent="call" open={open} store={store} />;
}
