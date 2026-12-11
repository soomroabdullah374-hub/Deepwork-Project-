'use client';
/*
 * Shares what the owner published (headline, phone number, notice bar, sections) with every design component,
 * and keeps the live caller count fresh while the page is open.
 */
import { createContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DEFAULT_SITE, normalizeSite } from '@/lib/site';

export const SiteContext = createContext(DEFAULT_SITE);

const REFRESH_MS = 30000;

export default function SiteProvider({ initial, children }) {
  const [site, setSite] = useState(() => normalizeSite(initial));

  useEffect(() => {
    let stopped = false;
    let timer = null;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const data = await api('GET', '/site');
        if (stopped) return;
        const next = normalizeSite(data);
        setSite((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch {
        /* keep what is shown; the next refresh tries again */
      }
    };
    // The server-rendered values can be up to 30 seconds old: refresh once straight away, then on a timer.
    refresh();
    timer = setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>;
}
