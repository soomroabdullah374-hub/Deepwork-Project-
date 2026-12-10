import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

export const metadata = { title: 'DeepWork: page not found' };

// Built from the "Empty search" state of the design's page and form states board.
export default function NotFound() {
  return (
    <div style={{ background: '#FAF9F5', color: '#141413', fontFamily: 'Inter, Arial, sans-serif', minHeight: '100vh' }}>
      <Header active="home" />
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '140px 24px 120px', textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#B5532F' }}>
          Error 404
        </p>
        <h1 style={{ margin: '14px 0 0', fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: 500, fontSize: 56, lineHeight: '60px', letterSpacing: '-0.03em' }}>
          Nothing lives at this address
        </h1>
        <p style={{ margin: '18px auto 0', maxWidth: 520, fontSize: 18, lineHeight: '28px', color: '#5E5D59' }}>
          Try the services list, or describe what you need to Fin and we&apos;ll tell you if we can help.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 32 }}>
          <Link href="/services" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 52, padding: '0 22px', borderRadius: 14, background: '#141413', color: '#FAF9F5', textDecoration: 'none', fontWeight: 600 }}>
            Show all services
          </Link>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 52, padding: '0 22px', borderRadius: 14, border: '1px solid #D1CFC5', background: '#FFFFFF', color: '#141413', textDecoration: 'none', fontWeight: 500 }}>
            Back to home
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
