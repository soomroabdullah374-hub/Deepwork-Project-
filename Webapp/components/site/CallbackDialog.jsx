'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Callback from '@/components/Callback';

/** The "book a call back" dialog from the design, shown over the page it was opened from. */
export default function CallbackDialog({ closeHref = '/' }) {
  const router = useRouter();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return <Callback onClose={() => router.push(closeHref, { scroll: false })} />;
}
