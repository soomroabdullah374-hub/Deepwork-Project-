'use client';
/*
 * The notice bar the owner switches on in the dashboard ("A strip at the very top, for holidays or closures"),
 * drawn like the strip in the dashboard's preview of the site.
 */
import { useContext } from 'react';
import { SiteContext } from './SiteProvider';

const CSS = `
@keyframes dwNoticeIn { from { opacity: 0; transform: translateY(-100%); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .dw-notice { animation: none !important; } }
`;

export default function NoticeBar() {
  const site = useContext(SiteContext);
  if (!site.tg.banner || !site.bannerText) return null;
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div
        className="dw-notice"
        role="status"
        style={{
          position: 'relative',
          zIndex: 41,
          background: '#1C1B19',
          color: '#FAF9F5',
          fontFamily: 'Inter, Arial, sans-serif',
          fontSize: '14px',
          lineHeight: '20px',
          fontWeight: 500,
          textAlign: 'center',
          padding: '10px 16px',
          animation: 'dwNoticeIn .4s cubic-bezier(.2,.8,.2,1) both',
        }}
      >
        {site.bannerText}
      </div>
    </>
  );
}
