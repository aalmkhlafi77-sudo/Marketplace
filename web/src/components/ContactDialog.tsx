import { useEffect, useRef, useState } from 'react';
import { useCustomization } from '../contexts/CustomizationContext';
import { platformContactHref } from '../lib/platform-contact';

export function ContactLink({ onOpen, className }: { onOpen?: () => void; className?: string }) {
  return <a href="#contact" className={className} onClick={event => { event.preventDefault(); onOpen?.(); window.dispatchEvent(new Event('marketplace:open-contact')); }}>تواصل معنا</a>;
}
export default function ContactDialog() {
  const { customization } = useCustomization();
  const dialog = useRef<HTMLDialogElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const channels = customization?.contact.channels?.filter(channel => channel.enabled && channel.value) ?? [];
  useEffect(() => {
    const show = () => { previousFocus.current = document.activeElement as HTMLElement; setOpen(true); };
    window.addEventListener('marketplace:open-contact', show);
    return () => window.removeEventListener('marketplace:open-contact', show);
  }, []);
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; previousFocus.current?.focus(); };
  }, [open]);
  function close() { dialog.current?.close(); setOpen(false); }
  return <dialog ref={dialog} className="platform-contact-dialog" aria-labelledby="platform-contact-title" onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close(); } }}>
    <header><span className="eyebrow">يسعدنا تواصلك</span><button type="button" aria-label="إغلاق نافذة التواصل" onClick={close}>×</button></header><h2 id="platform-contact-title">تواصل معنا</h2><p>اختر وسيلة التواصل المناسبة لك.</p>
    <div className="platform-contact-channels">{channels.map(channel => <a key={channel.type} href={platformContactHref(channel)} target={channel.type === 'whatsapp' ? '_blank' : undefined} rel={channel.type === 'whatsapp' ? 'noopener noreferrer' : undefined}><span>{({ phone: 'الاتصال المباشر', whatsapp: 'واتساب', email: 'البريد الإلكتروني' })[channel.type]}</span><strong dir="ltr">{channel.value}</strong></a>)}</div>
    {!channels.length && <p>لم تُعلن وسائل التواصل حالياً.</p>}
  </dialog>;
}
