'use client';
/*
 * Counts visits for the Visitors panel on the dashboard's Website screen (see Backend/app/services/visits.py).
 *
 * Each page view reports when it opens, every 30 seconds while the tab is visible (so "on the site now" stays
 * right), how far down the page the visitor has read (in steps of 10%) and any tap on a call button, which opens the get-the-app dialog.
 * The visitor is a random id kept in this browser: no name, no cookie, nothing that identifies a person.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { beacon } from '@/lib/api';

const HEARTBEAT_MS = 30000;

function randomId() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 32);
  }
}

function visitorId() {
  try {
    let id = localStorage.getItem('dw_visitor');
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = randomId();
      localStorage.setItem('dw_visitor', id);
    }
    return id;
  } catch {
    // Storage blocked (private mode): count this page view on its own.
    return randomId();
  }
}

function readDepth() {
  const doc = document.documentElement;
  const height = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
  if (!height) return 0;
  const seen = (window.scrollY + window.innerHeight) / height;
  return Math.max(0, Math.min(100, Math.floor(seen * 10) * 10));
}

export default function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return undefined;
    const visitor = visitorId();
    const view = randomId();
    let depth = readDepth();
    let sentDepth = -1;
    const send = (call = false) => {
      sentDepth = depth;
      beacon('/visit', { view, visitor, path: pathname, depth, call });
    };
    send();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') send();
    }, HEARTBEAT_MS);
    const onScroll = () => {
      const d = readDepth();
      if (d > depth) depth = d;
      if (depth > sentDepth) send();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') send();
    };
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href^="/get-app"], a[href^="/callback"]') : null;
      if (a) send(true);
    };
    const onHide = () => send();

    let raf = 0;
    const onScrollThrottled = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        onScroll();
      });
    };
    window.addEventListener('scroll', onScrollThrottled, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('click', onClick, true);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScrollThrottled);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('pagehide', onHide);
      // Leaving for another page of the site: the last word on how far this one was read.
      if (depth > sentDepth) send();
    };
  }, [pathname]);

  return null;
}
