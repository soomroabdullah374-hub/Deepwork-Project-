import TrackOrder from '@/components/TrackOrder';
import { getPublic } from '@/lib/server';

export const metadata = { title: 'DeepWork: track your order' };

export default async function TrackOrderPage({ searchParams }) {
  const sp = await searchParams;
  const id = typeof sp?.id === 'string' ? sp.id : undefined;
  // "Try a sample": demo orders only, so the row goes once the demo data is cleared
  const samples = await getPublic('/track-samples', 30);
  return <TrackOrder key={id || ''} initialId={id} samples={Array.isArray(samples) ? samples : []} />;
}
