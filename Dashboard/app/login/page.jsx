import DashLogin from '@/components/DashLogin';

export const metadata = { title: 'Dashboard: Sign in' };

/** Sign in, sign out (?signout=1), an expired session (?expired=1) or a team invite (?invite=token). */
export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  const next = typeof sp?.next === 'string' && sp.next.startsWith('/') && !sp.next.startsWith('//') ? sp.next : '/';
  return (
    <DashLogin
      next={next}
      signout={sp?.signout === '1'}
      expired={sp?.expired === '1'}
      invite={typeof sp?.invite === 'string' ? sp.invite : ''}
    />
  );
}
