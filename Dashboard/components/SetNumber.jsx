'use client';
/*
 * A number the owner changes right where it is shown: the month's goal on Overview and the call minutes in the sidebar.
 * It looks like the design's plain text until it is pointed at; for the rest of the team it is plain text.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { api, screen, shareNav, toast } from '../lib/client';

const W = 252;                      // how wide the small form is
const n0 = (v) => Number(v || 0).toLocaleString('en-US');
const FONT = '600 13px Inter, Arial, sans-serif';
const CSS = '.setno:hover,.setno[aria-expanded="true"]{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}'
  + '.setno:focus-visible,.setnobox button:focus-visible{outline:2px solid #D97757;outline-offset:2px;border-radius:6px}'
  + '@keyframes setnoIn{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion: reduce){.setnobox{animation:none!important}}';

export default function SetNumber({ text, can, dark = false, field, value, min, max, label, unit = '', hint, saved, onSaved, style }) {
  const [at, setAt] = React.useState(null);     // where the small form stands, or null while it is closed
  const [v, setV] = React.useState('');
  const [bad, setBad] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const button = React.useRef(null);
  const box = React.useRef(null);
  const id = React.useId();

  React.useEffect(() => {
    if (!at) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target) && !button.current.contains(e.target)) setAt(null); };
    const key = (e) => { if (e.key === 'Escape') { setAt(null); button.current.focus(); } };
    const moved = () => setAt(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', moved);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', moved);
    };
  }, [at]);

  if (!can) return <span style={style}>{text}</span>;

  const close = () => { setAt(null); button.current.focus(); };

  const toggle = () => {
    if (at) { setAt(null); return; }
    const r = button.current.getBoundingClientRect();
    const up = r.bottom > window.innerHeight - 220 && r.top > 220;      // no room below the number
    setV(n0(value));
    setBad('');
    setAt({ up, left: window.scrollX + Math.max(12, Math.min(window.innerWidth - W - 12, r.left - 16)), top: window.scrollY + (up ? r.top - 10 : r.bottom + 10) });
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const plain = v.replace(/[\s,$]/g, '');
    if (!/^\d+$/.test(plain) || Number(plain) < min || Number(plain) > max) {
      setBad('Enter a whole number from ' + n0(min) + ' to ' + n0(max) + '.');
      return;
    }
    setBusy(true);
    try {
      await api('PUT', '/settings/targets', { [field]: Number(plain) });
      if (onSaved) await onSaved(); else shareNav(await screen('nav'));
      toast(null, saved);
      close();
    } catch (err) {
      setBad(err.message || 'That did not work.');
    }
    setBusy(false);
  };

  const c = dark
    ? { card: '#242320', edge: '#3A3934', field: '#1C1B19', line: '#44433E', ink: '#FAF9F5', soft: '#A8A69D', bad: '#F1B49C', go: '#D97757', goInk: '#1C1B19', shade: '.45' }
    : { card: '#FFFFFF', edge: '#E8E6DC', field: '#FAF9F5', line: '#D1CFC5', ink: '#141413', soft: '#5E5D59', bad: '#9E2F1F', go: '#141413', goInk: '#FAF9F5', shade: '.18' };

  return (<>
    <style>{CSS}</style>
    <button ref={button} type="button" className="setno" onClick={toggle} aria-haspopup="dialog" aria-expanded={!!at} title={label + ': change it'}
      style={{ font: 'inherit', color: 'inherit', ...style, margin: 0, padding: 0, border: 0, background: 'transparent', cursor: 'pointer' }}>{text}</button>
    {at && createPortal(
      <div ref={box} className="setnobox" style={{ position: 'absolute', left: at.left, top: at.top, width: W, transform: at.up ? 'translateY(-100%)' : 'none', zIndex: 60, animation: 'setnoIn .18s ease both' }}>
        <form role="dialog" aria-label={label} onSubmit={save} noValidate
          style={{ boxSizing: 'border-box', padding: 16, borderRadius: 16, display: 'flex', flexDirection: 'column', gap: 10, fontFamily: 'Inter, Arial, sans-serif', background: c.card, border: '1px solid ' + c.edge, boxShadow: '0 18px 40px rgba(20,20,19,' + c.shade + ')' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: c.ink }}>{label}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, height: 44, padding: '0 12px', borderRadius: 12, border: '1.5px solid ' + (bad ? c.bad : c.line), background: c.field }}>
              {unit && <span aria-hidden="true" style={{ fontSize: 15, color: c.soft }}>{unit}</span>}
              <input autoFocus inputMode="numeric" value={v} aria-invalid={!!bad} aria-describedby={id} onFocus={(e) => e.target.select()}
                onChange={(e) => { setV(e.target.value); setBad(''); }}
                style={{ flex: 1, minWidth: 0, padding: 0, border: 0, outline: 0, background: 'transparent', color: c.ink, fontFamily: "'JetBrains Mono', monospace", fontSize: 15 }} />
            </span>
          </label>
          <span id={id} role={bad ? 'alert' : undefined} style={{ fontSize: 12, lineHeight: '17px', color: bad ? c.bad : c.soft }}>{bad || hint}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="submit" disabled={busy} style={{ flex: 1, height: 38, border: 0, borderRadius: 11, background: c.go, color: c.goInk, font: FONT, cursor: 'pointer' }}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={close} style={{ height: 38, padding: '0 14px', borderRadius: 11, border: '1px solid ' + c.line, background: 'transparent', color: c.ink, font: FONT, cursor: 'pointer' }}>Cancel</button>
          </span>
        </form>
      </div>, document.body)}
  </>);
}
