import DashLogin from '@/components/DashLogin';

export const metadata = { title: 'Dashboard: Sign in' };

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  return <DashLogin next={typeof sp?.next === 'string' ? sp.next : '/'} signout={sp?.signout === '1'} />;
}
