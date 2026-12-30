'use client';
/*
 * "Get the app to talk to Fin": every call button of the website opens it over the page it is on, at /get-app (or
 * /callback, for booking a call back). Wide screens get the dialog with the QR code, phones the sheet from the bottom.
 */
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import GetApp from '@/components/GetApp';
import GetAppMobile from '@/components/GetAppMobile';

const PHONE = '(max-width: 640px)';

/** From ?open= in an email's button or a QR code: the booking screen, or one call ("call/c_0123"). */
function screen(open) {
  if (open === 'callback') return 'callback';
  return /^call\/c_\d{1,10}$/.test(open || '') ? open : '';
}

function Dialog({ intent, open, store, onClose }) {
  const root = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [wide, setWide] = useState(false); // the picture of the app is drawn only where it is seen
  const at = screen(open);
  const props = { intent: at === 'callback' ? 'callback' : intent, open: at === 'callback' ? '' : at, store, onClose };

  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const size = () => setWide(!media.matches);
    size();
    media.addEventListener('change', size);
    return () => media.removeEventListener('change', size);
  }, []);

  useEffect(() => {
    const el = root.current;
    const before = document.activeElement;
    // the page behind stays put and out of reach until the dialog closes
    const others = [...document.body.children].filter((x) => !x.contains(el) && !x.inert && !['SCRIPT', 'STYLE', 'LINK', 'NEXTJS-PORTAL'].includes(x.tagName));
    others.forEach((x) => { x.inert = true; });
    const { overflow, paddingRight } = document.body.style;
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (bar > 0) document.body.style.paddingRight = bar + 'px';
    const shown = [...el.querySelectorAll('[role="dialog"]')].find((x) => x.getClientRects().length);
    if (shown) shown.focus({ preventScroll: true });
    const key = (e) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      others.forEach((x) => { x.inert = false; });
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
      if (before && before.isConnected && before !== document.body) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={root}>
      <div className="dw-only-desktop"><GetApp {...props} preview={wide} /></div>
      <div className="dw-only-mobile"><GetAppMobile {...props} /></div>
    </div>
  );
}

/**
 * `over`: opened from a page of the site (app/@modal), so closing goes back to it. Opened by its own address, it closes
 * to the home page behind it.
 */
export default function AppDialog({ over = false, ...props }) {
  const router = useRouter();
  const path = usePathname();
  // the slot keeps its last screen when a link in the dialog leads to another page
  if (path !== '/get-app' && path !== '/callback') return null;
  return <Dialog {...props} onClose={() => (over ? router.back() : router.push('/', { scroll: false }))} />;
}
