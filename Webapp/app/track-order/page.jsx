import TrackOrder from '@/components/TrackOrder';

export const metadata = { title: 'DeepWork: track your order' };

export default async function TrackOrderPage({ searchParams }) {
  const sp = await searchParams;
  const id = typeof sp?.id === 'string' ? sp.id : undefined;
  return <TrackOrder initialId={id} />;
}
