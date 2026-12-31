'use client';
/* Wraps every dashboard screen: shares the navigation data, or explains what went wrong when the screen could not load. */
import React from 'react';
import { watchCalls } from '@/lib/calls';
import { NavProvider } from '@/lib/nav';

export default function Screen({ nav, error, children }) {
  React.useEffect(() => { if (nav) watchCalls(nav); }, [nav]);
  if (error) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F6F4EE', fontFamily: 'Inter, Arial, sans-serif' }}>
        <div role="alert" style={{ maxWidth: 440, padding: 28, borderRadius: 18, background: '#FFFFFF', border: '1px solid #E8E6DC', color: '#141413' }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 600 }}>This screen could not load</h1>
          <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.5, color: '#5E5D59' }}>{error}</p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={() => window.location.reload()} style={{ height: 40, padding: '0 16px', borderRadius: 10, border: 0, background: '#141413', color: '#FAF9F5', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Try again</button>
            <a href="/" style={{ display: 'inline-flex', alignItems: 'center', height: 40, padding: '0 16px', borderRadius: 10, border: '1px solid #DEDBD0', color: '#141413', fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>Overview</a>
          </div>
        </div>
      </main>
    );
  }
  return <NavProvider nav={nav}>{children}</NavProvider>;
}
