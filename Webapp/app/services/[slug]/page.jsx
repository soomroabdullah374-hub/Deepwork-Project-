import { notFound } from 'next/navigation';
import ServiceDetail from '@/components/ServiceDetail';
import { SERVICES } from '@/lib/routes';

export const dynamicParams = false;

export function generateStaticParams() {
  return SERVICES.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const svc = SERVICES.find((s) => s.slug === slug);
  return { title: svc ? 'DeepWork: ' + svc.title : 'DeepWork: service detail' };
}

export default async function ServicePage({ params }) {
  const { slug } = await params;
  const index = SERVICES.findIndex((s) => s.slug === slug);
  if (index < 0) notFound();
  return (
    <div style={{ background: '#FAF9F5' }}>
      <ServiceDetail svc={index} />
    </div>
  );
}
