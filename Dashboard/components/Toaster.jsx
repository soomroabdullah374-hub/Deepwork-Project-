'use client';
/* Short confirmations and errors after an action ("Order moved to Confirmed", "That did not work"). */
import React from 'react';

export default function Toaster() {
  const [t, setT] = React.useState(null);
  React.useEffect(() => {
    let timer;
    const onToast = (e) => {
      clearTimeout(timer);
      setT({ ...e.detail, id: Date.now() });
      timer = setTimeout(() => setT(null), e.detail.bad ? 6000 : 3500);
    };
    window.addEventListener('dw:toast', onToast);
    return () => { window.removeEventListener('dw:toast', onToast); clearTimeout(timer); };
  }, []);
  if (!t) return null;
  return (
    <div role={t.bad ? 'alert' : 'status'} key={t.id}
      style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 1000, maxWidth: 'min(92vw, 520px)',
        padding: '12px 18px', borderRadius: 12, fontFamily: 'Inter, Arial, sans-serif', fontSize: 14, fontWeight: 500, lineHeight: 1.4,
        background: t.bad ? '#9E2F1F' : '#141413', color: '#FAF9F5', boxShadow: '0 12px 32px rgba(20,20,19,.25)', animation: 'dwToast .25s ease-out both' }}>
      {t.text}
      <style>{'@keyframes dwToast{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}'}</style>
    </div>
  );
}
