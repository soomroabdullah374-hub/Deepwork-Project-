/*
 * The frame of the two text pages behind the footer's "Privacy" and "Terms" links: the opening with the short version,
 * the list of contents and the text. The design has the links but no pages for them, so these use its headings, dark
 * card and colours.
 */
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import AskDee from '@/components/AskDee';

const SERIF = "'Source Serif 4', Georgia, serif";

const CSS = `
.lg a{color:#B5532F}.lg a:hover{color:#9A4426}
.lg :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:8px}
.lg .rise{animation:lgRise .9s cubic-bezier(.2,.8,.2,1) both}
@keyframes lgRise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
.lg .hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;align-items:center;max-width:1240px;margin:0 auto;padding:80px 32px 88px;box-sizing:border-box}
.lg h1{margin:0;font-family:${SERIF};font-weight:500;font-size:clamp(46px,5.6vw,76px);line-height:1.03;letter-spacing:-0.035em;max-width:11ch}
.lg .cols{display:grid;grid-template-columns:250px minmax(0,1fr);gap:72px;max-width:1240px;margin:0 auto;padding:72px 32px 120px;box-sizing:border-box}
.lg .toc{position:sticky;top:112px;align-self:start;display:flex;flex-direction:column;gap:2px;margin-left:-14px}
.lg .toc a{display:flex;align-items:center;min-height:40px;padding:0 14px;border-radius:12px;color:#5E5D59;font-size:15px;line-height:20px;text-decoration:none;transition:background-color .2s,color .2s}
.lg .toc a:hover{background:#EFEDE6;color:#141413}
.lg .text{max-width:760px;display:flex;flex-direction:column;gap:56px}
.lg .text section{scroll-margin-top:112px}
.lg h2{margin:0 0 16px;font-family:${SERIF};font-weight:500;font-size:34px;line-height:40px;letter-spacing:-0.02em}
.lg h3{margin:26px 0 8px;font-size:17px;line-height:26px;font-weight:600}
.lg .text p,.lg .text li{font-size:17px;line-height:29px;color:#3D3C38}
.lg .text p{margin:0 0 14px}
.lg .text p:last-child{margin-bottom:0}
.lg .text ul{margin:0 0 14px;padding-left:22px}
.lg .text li{margin-bottom:6px}
.lg .text li::marker{color:#D97757}
.lg table{width:100%;border-collapse:separate;border-spacing:0;margin:6px 0 18px;background:#FFFFFF;border:1px solid #E2DED3;border-radius:20px;overflow:hidden}
.lg th,.lg td{padding:16px 20px;text-align:left;vertical-align:top;font-size:15px;line-height:23px;border-top:1px solid #EFEDE6}
.lg thead th{border-top:0;background:#F3F1EA;color:#5E5D59;font-size:13px;line-height:18px;font-weight:600;padding:12px 20px}
.lg tbody th{font-weight:600;color:#141413;width:28%}
.lg td{color:#5E5D59}
@media (max-width:900px){
  .lg .hero{grid-template-columns:1fr;gap:36px;padding:48px 20px 56px}
  .lg .cols{grid-template-columns:1fr;gap:40px;padding:48px 20px 88px}
  .lg .toc{position:static}
  .lg .toc a{min-height:44px}
}
@media (max-width:620px){
  .lg h2{font-size:29px;line-height:35px}
  .lg thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .lg tr{display:block;padding:14px 18px;border-top:1px solid #EFEDE6}
  .lg tbody tr:first-child{border-top:0}
  .lg th,.lg td,.lg tbody th{display:block;width:auto;padding:0;border:0}
  .lg td{margin-top:4px}
}
@media (prefers-reduced-motion:reduce){.lg *{animation:none!important;transition:none!important}}
`;

/** `short`: the short version, a few sentences. `parts`: [id, heading, text]. */
export default function Legal({ title, lead, changed, short, parts }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="lg" style={{ background: '#FAF9F5', color: '#141413', fontFamily: 'Inter, Arial, sans-serif' }}>
        <Header active="none" />
        <main>
          <div className="hero">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <h1 className="rise">{title}</h1>
              <p className="rise" style={{ animationDelay: '100ms', margin: 0, fontSize: 19, lineHeight: '31px', color: '#5E5D59', maxWidth: '46ch' }}>{lead}</p>
              <p className="rise" style={{ animationDelay: '160ms', margin: 0, fontSize: 14, lineHeight: '21px', color: '#6F6E68' }}>Last changed on {changed}</p>
            </div>
            <div className="rise" style={{ animationDelay: '180ms', position: 'relative', background: '#1C1B19', color: '#FAF9F5', borderRadius: 32, padding: '30px 30px 12px', overflow: 'hidden', boxShadow: '0 50px 100px rgba(20,20,19,.28)' }}>
              <span aria-hidden="true" style={{ position: 'absolute', right: -140, top: -160, width: 440, height: 440, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(217,119,87,.25), transparent)', pointerEvents: 'none' }} />
              <h2 style={{ position: 'relative', margin: 0, fontFamily: SERIF, fontWeight: 400, fontSize: 24, lineHeight: '30px', letterSpacing: '-0.01em' }}>The short version</h2>
              <ul style={{ position: 'relative', listStyle: 'none', margin: '10px 0 0', padding: 0 }}>
                {short.map((line, k) => (
                  <li key={k} style={{ display: 'flex', gap: 14, padding: '16px 0', borderTop: k ? '1px solid #3A3934' : 0, fontSize: 16, lineHeight: '25px', color: '#E6E1D6' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F1B49C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: '0 0 18px', marginTop: 4 }}><path d="M20 6 9 17l-5-5" /></svg>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div style={{ background: '#FFFFFF', borderTop: '1px solid #EFEDE6' }}>
            <div className="cols">
              <nav className="toc" aria-label="On this page">
                {parts.map(([id, h]) => <a key={id} href={'#' + id}>{h}</a>)}
              </nav>
              <div className="text">
                {parts.map(([id, h, text]) => (
                  <section key={id} id={id} aria-labelledby={id + '-h'}>
                    <h2 id={id + '-h'}>{h}</h2>
                    {text}
                  </section>
                ))}
              </div>
            </div>
          </div>
        </main>
        <Footer />
        <AskDee />
      </div>
    </>
  );
}

/** Rows of [what, ...the rest]. `head`: the columns' names. */
export function Table({ head, rows }) {
  return (
    <table>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(([first, ...rest]) => (
          <tr key={first}><th scope="row">{first}</th>{rest.map((t, k) => <td key={k}>{t}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}
