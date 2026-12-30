'use client';
/*
 * The phone in the get-the-app dialog: the DeepWork app's call screen and its call-back screen, drawn from the
 * design (AppCall.dc.html and AppCallback.dc.html) as a picture. The days, the times and what is already booked are real.
 */
import { useContext, useEffect, useState } from 'react';
import { DcStyle } from '../lib/dc';
import { api } from '../lib/api';
import { appSlots, bookingDays } from '../lib/slots';
import { hoursLine } from '../lib/site';
import { SiteContext } from './site/SiteProvider';

const SERIF = "'Source Serif 4', Georgia, serif";
const Icon = ({ d, size = 16, color = 'currentColor', w = 2.2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const BACK = 'M15 6l-6 6 6 6';
const MIC = 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3';
const MIC_SMALL = 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2';

const CALL_CSS = '@keyframes acDraw{from{stroke-dasharray:0 238.76}to{stroke-dasharray:191.01 238.76}}\n@keyframes acSpin{to{transform:rotate(360deg)}}\n@keyframes acDot{0%{transform:scale(0)}65%{transform:scale(1.35)}100%{transform:scale(1)}}\n@keyframes acRing{0%,100%{box-shadow:0 0 0 0 rgba(181,83,47,.6)}70%{box-shadow:0 0 0 14px rgba(181,83,47,0)}}';
const TRIES = ['I need a website for my bakery', 'How much is a logo?', 'Where is order DW-2026-0042?'];

/** "Ask Fin anything, out loud": the call screen before the call starts. */
export function CallPreview() {
  const link = { minHeight: '44px', display: 'inline-flex', alignItems: 'center', color: '#F1B49C', fontSize: '14px', fontWeight: '600', textDecoration: 'underline' };
  const lang = (on) => ({ minHeight: '38px', padding: '0 18px', borderRadius: '10px', fontSize: '14px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', background: on ? '#FAF9F5' : 'transparent', color: on ? '#1C1B19' : '#C9C7BE' });
  return (
    <div style={{ width: '390px', height: '844px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: '#1C1B19', color: '#FAF9F5', fontFamily: 'Inter, Arial, sans-serif', overflow: 'hidden', position: 'relative' }}>
      <DcStyle css={CALL_CSS} />
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '18px 16px 6px' }}>
        <span style={{ width: '44px', height: '44px', borderRadius: '14px', background: '#2A2925', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon d={BACK} size={18} w={2.4} /></span>
        <div style={{ flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ fontFamily: SERIF, fontSize: '20px', fontWeight: '600' }}>Fin</span>
          <span style={{ fontSize: '12px', color: '#A8A69D' }}>Ready when you are</span>
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '30px', padding: '0 10px', borderRadius: '999px', background: '#262521', fontSize: '11px', fontWeight: '700', color: '#A8A69D' }}>
          <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: '2px', height: '12px' }}>
            {[4, 7, 10, 12].map((h) => <span key={h} style={{ width: '3px', height: h + 'px', borderRadius: '1px', background: 'currentColor' }} />)}
          </span>
          HD
        </span>
      </div>
      <div style={{ position: 'relative', height: '262px', flex: '0 0 262px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="150" height="150" viewBox="0 0 100 100" style={{ overflow: 'visible' }}>
          <g style={{ transformOrigin: '50px 50px', animation: 'acSpin 12s linear infinite' }}>
            <circle cx="50" cy="50" r="38" fill="none" stroke="#D97757" strokeWidth="13" strokeLinecap="round" strokeDasharray="191.01 238.76" transform="rotate(-90 50 50)" style={{ animation: 'acDraw 1.1s cubic-bezier(.2,.8,.2,1) both' }} />
            <circle cx="27.7" cy="19.3" r="7.5" fill="#D97757" style={{ transformOrigin: '27.7px 19.3px', animation: 'acDot .5s .9s both' }} />
          </g>
        </svg>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '0 24px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', height: '34px', padding: '0 14px', borderRadius: '999px', background: '#262521', fontSize: '14px', fontWeight: '600' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', height: '14px' }}>
            {[0, 1, 2, 3, 4].map((k) => <span key={k} style={{ width: '3px', height: '100%', borderRadius: '2px', background: 'currentColor', transform: 'scaleY(.25)' }} />)}
          </span>
          Fin is online
        </span>
        <span style={{ fontSize: '13px', color: '#A8A69D' }}>Free call over the internet</span>
      </div>
      <div style={{ flex: '1', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: '12px', padding: '0 18px 24px' }}>
        <span style={{ textAlign: 'center', fontFamily: SERIF, fontWeight: '500', fontSize: '28px', lineHeight: '34px' }}>Ask Fin anything, out loud</span>
        <div style={{ alignSelf: 'center', display: 'flex', padding: '4px', borderRadius: '14px', background: '#262521' }}>
          <span style={lang(true)}>English</span>
          <span lang="ur" style={lang(false)}>اردو</span>
        </div>
        <span style={{ fontSize: '12px', fontWeight: '600', color: '#A8A69D', marginTop: '4px' }}>Try saying</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {TRIES.map((t) => (
            <span key={t} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '48px', boxSizing: 'border-box', padding: '0 14px', borderRadius: '14px', border: '1px solid #33312C', background: '#262521', fontSize: '15px' }}><Icon d={MIC_SMALL} color="#D97757" />{t}</span>
          ))}
        </div>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '12px', color: '#A8A69D' }}><Icon d="M5 12.55a11 11 0 0 1 14 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01" size={14} color="#9AB07D" w={2.4} />Free over the internet. Ask for a person any time.</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '10px', minHeight: '60px', borderRadius: '20px', background: '#D97757', color: '#1C1B19', fontSize: '17px', fontWeight: '700', animation: 'acRing 2.4s ease-out infinite' }}><Icon d={MIC} size={20} w={2.4} />Start talking</span>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '18px' }}><span style={link}>Type instead</span><span style={link}>Book a call back</span></div>
      </div>
    </div>
  );
}

const WAYS = [['In the app', 'Your phone rings inside DeepWork. No number needed.', 'Free'], ['A normal phone call', 'We call the number you give us.', '']];
const TOPICS = ['A new project', 'A price', 'My order', 'A change', 'Something else'];
const legend = { fontSize: '14px', fontWeight: '600' };
/** "14:00" -> "2:00 pm" */
const clock12 = (t) => (Number(t.slice(0, 2)) % 12 || 12) + t.slice(2) + (Number(t.slice(0, 2)) < 12 ? ' am' : ' pm');

/** "Pick a time. We call you.": the call-back screen, with the next free time picked. */
export function CallbackPreview() {
  const site = useContext(SiteContext);
  const [av, setAv] = useState(null);
  useEffect(() => {
    let gone = false;
    api('GET', '/callbacks/availability?days=21').then((x) => { if (!gone) setAv(x); }, () => { /* the opening hours still show */ });
    return () => { gone = true; };
  }, []);
  const days = bookingDays(site, av, { count: 5, slots: appSlots, fromToday: true, pastTaken: true });
  const day = Math.min(1, days.length - 1);
  const slots = days[day] ? days[day].slots : [];
  const free = slots.map((x, i) => i).filter((i) => !slots[i].taken);
  const slot = free.length ? free[Math.floor(free.length / 2)] : -1;
  const top = (d) => (d.k === 0 ? 'Today' : d.k === 1 ? 'Tomorrow' : d.w);
  return (
    <div style={{ width: '390px', height: '844px', display: 'flex', flexDirection: 'column', background: '#FAF9F5', color: '#141413', fontFamily: 'Inter, Arial, sans-serif', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '16px 16px 6px' }}>
        <span style={{ width: '44px', height: '44px', boxSizing: 'border-box', borderRadius: '14px', background: '#FFFFFF', border: '1px solid #E8E6DC', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon d={BACK} size={18} w={2.4} /></span>
        <span style={{ flex: '1', fontWeight: '600', fontSize: '16px' }}>Book a call back</span>
      </div>
      <div style={{ flex: '1', minHeight: '0', overflow: 'hidden', padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 2px' }}>
          <span style={{ fontFamily: SERIF, fontWeight: '500', fontSize: '30px', lineHeight: '36px', letterSpacing: '-0.02em' }}>Pick a time. We call you.</span>
          <span style={{ fontSize: '15px', lineHeight: '22px', color: '#5E5D59' }}>{hoursLine(site)}</span>
        </div>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={legend}>Day</span>
          <div style={{ display: 'flex', gap: '8px', margin: '0 -16px', padding: '0 16px 2px', overflow: 'hidden' }}>
            {days.map((d, k) => (
              <span key={d.date} style={{ flex: '0 0 auto', minWidth: '78px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', padding: '10px 12px', borderRadius: '18px', background: k === day ? '#1C1B19' : '#FFFFFF', color: k === day ? '#FAF9F5' : '#141413', border: '1px solid ' + (k === day ? '#1C1B19' : '#E8E6DC') }}>
                <span style={{ fontSize: '12px', opacity: '.8' }}>{top(d)}</span>
                <span style={{ fontFamily: SERIF, fontSize: '22px', lineHeight: '26px', fontWeight: '600' }}>{d.n}</span>
              </span>
            ))}
          </div>
        </div>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={legend}>Time</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px' }}>
            {slots.map((x, k) => (
              <span key={x.t} style={{ minHeight: '46px', boxSizing: 'border-box', borderRadius: '14px', fontSize: '14px', fontWeight: '600', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', justifyContent: 'center', ...(x.taken ? { background: '#F3F1EA', color: '#9C9A92', border: '1px dashed #D1CFC5', textDecoration: 'line-through' } : k === slot ? { background: '#B5532F', color: '#FFFFFF', border: '1px solid #B5532F' } : { background: '#FFFFFF', border: '1px solid #E8E6DC' }) }}>{clock12(x.t).slice(0, -3)}</span>
            ))}
          </div>
        </div>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={legend}>How should we reach you?</span>
          {WAYS.map(([t, s, tag], k) => (
            <span key={t} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px', borderRadius: '18px', background: '#FFFFFF', border: '1.5px solid ' + (k ? '#E8E6DC' : '#141413') }}>
              <span style={{ width: '22px', height: '22px', flex: '0 0 22px', borderRadius: '50%', boxSizing: 'border-box', border: k ? '2px solid #9C9A92' : '7px solid #B5532F' }} />
              <span style={{ flex: '1', display: 'flex', flexDirection: 'column' }}><span style={{ fontWeight: '600', fontSize: '15px' }}>{t}</span><span style={{ fontSize: '13px', lineHeight: '18px', color: '#5E5D59' }}>{s}</span></span>
              {tag ? <span style={{ padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '700', background: '#EEF3E8', color: '#3F4B30' }}>{tag}</span> : null}
            </span>
          ))}
        </div>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={legend}>What is it about?</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {TOPICS.map((t, k) => <span key={t} style={{ minHeight: '44px', boxSizing: 'border-box', padding: '0 14px', borderRadius: '999px', fontSize: '14px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', ...(k ? { background: '#FFFFFF', border: '1px solid #D1CFC5' } : { background: '#141413', color: '#FAF9F5', border: '1px solid #141413' }) }}>{t}</span>)}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '12px 16px 24px', background: '#FFFFFF', borderTop: '1px solid #E8E6DC' }}>
        <span style={{ fontSize: '13px', color: '#5E5D59', textAlign: 'center' }}>{slot >= 0 ? top(days[day]) + ', ' + clock12(slots[slot].t) + ', in the app' : 'Pick a free time to continue'}</span>
        <span style={{ minHeight: '56px', borderRadius: '18px', fontSize: '16px', fontWeight: '700', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#B5532F', color: '#FFFFFF' }}>Book this call</span>
      </div>
    </div>
  );
}
