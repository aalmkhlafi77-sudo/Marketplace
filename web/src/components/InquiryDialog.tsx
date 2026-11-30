import { useEffect, useRef, useState } from 'react';
import { buildInquiryUrl, formatNumber, type InquiryChannel, type InquiryContext } from '../lib/catalog';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function playOptInTone() {
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return;
  try {
    const audio = new AudioContextConstructor();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.018, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.055);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.055);
    oscillator.onended = () => { void audio.close().catch(() => undefined); };
  } catch { /* Optional feedback must never block inquiry navigation. */ }
}

export default function InquiryDialog({
  open, onClose, channels, context, whatsappTemplate,
}: {
  open: boolean;
  onClose: () => void;
  channels: InquiryChannel[];
  context: InquiryContext;
  whatsappTemplate: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [selectedType, setSelectedType] = useState(channels[0]?.type ?? '');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [vibrationEnabled, setVibrationEnabled] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches);
  const [motionEnabled, setMotionEnabled] = useState(() => typeof window !== 'undefined' && !window.matchMedia(REDUCED_MOTION_QUERY).matches);
  const channelKey = channels.map((channel) => `${channel.type}\u0000${channel.value}`).join('\u0001');
  useEffect(() => {
    setSelectedType(channels[0]?.type ?? '');
    setNote('');
  }, [channelKey, context.productSlug, context.productTitle]);
  useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
      if (event.matches) setMotionEnabled(false);
    };
    setReducedMotion(media.matches);
    if (media.matches) setMotionEnabled(false);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const types = [...new Set(channels.map((channel) => channel.type))];
  const href = buildInquiryUrl(channels, context, note, selectedType, whatsappTemplate);
  const label: Record<string, string> = { whatsapp: 'واتساب', phone: 'اتصال هاتفي', email: 'البريد الإلكتروني', url: 'موقع المتجر' };
  function applyOptInEffects() {
    if (soundEnabled) playOptInTone();
    if (vibrationEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(16); } catch { /* Unsupported haptics never block contact. */ }
    }
  }
  return (
    <dialog ref={dialogRef} className={`inquiry-dialog${motionEnabled && !reducedMotion ? ' motion-enabled' : ''}`} aria-labelledby="inquiry-title" onClose={onClose} onCancel={onClose}>
      <div className="inquiry-dialog-head">
        <div><span className="eyebrow">تواصل مباشر مع المتجر</span><h2 id="inquiry-title">استفسار عن {context.productTitle}</h2></div>
        <button type="button" className="icon-button" aria-label="إغلاق نافذة الاستفسار" onClick={onClose}>×</button>
      </div>
      <p className="muted small">سيتم فتح تطبيق أو موقع القناة المحددة. لا ينشئ الاستفسار طلباً ولا يحجز مخزوناً.</p>
      {types.length > 1 && <fieldset className="inquiry-channel-options"><legend>اختر قناة التواصل</legend>{types.map((type) => <label key={type}><input type="radio" name="inquiry-channel" value={type} checked={selectedType === type} onChange={() => setSelectedType(type)} />{label[type] ?? type}</label>)}</fieldset>}
      <label className="inquiry-note-label">أضف ملاحظة (اختياري)<textarea value={note} onChange={(event) => setNote(event.target.value.slice(0, 500))} maxLength={500} rows={4} placeholder="اكتب سؤالك أو تفاصيل اللون والمقاس المطلوب" /></label>
      <small className="field-help">{formatNumber(note.length)}/{formatNumber(500)} حرفاً · سيتم تضمين رابط المنتج والاختيار الحالي.</small>
      <details className="inquiry-effects">
        <summary>تفضيلات المؤثرات الاختيارية</summary>
        <label><input type="checkbox" checked={soundEnabled} onChange={(event) => setSoundEnabled(event.target.checked)} /> صوت خفيف عند المتابعة</label>
        <label><input type="checkbox" checked={vibrationEnabled} onChange={(event) => setVibrationEnabled(event.target.checked)} /> اهتزاز خفيف عند المتابعة</label>
        <label><input type="checkbox" checked={motionEnabled && !reducedMotion} disabled={reducedMotion} onChange={(event) => setMotionEnabled(event.target.checked)} /> حركة انتقالية بسيطة{reducedMotion ? ' (موقوفة حسب إعداد الجهاز)' : ''}</label>
      </details>
      <div className="btn-row inquiry-actions">
        {href ? <a className="button" href={href} target={href.startsWith('tel:') ? undefined : '_blank'} rel="noreferrer" onClick={() => {
          applyOptInEffects();
          if (context.productId) {
            void fetch('/api/inquiries/started', {
              method: 'POST', credentials: 'same-origin', keepalive: true,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ productId: context.productId, ...(context.variantId ? { variantId: context.variantId } : {}), channelType: selectedType }),
            }).catch(() => undefined);
          }
          onClose();
        }}>متابعة إلى {label[selectedType] ?? 'التواصل'}</a> : <p className="error" role="alert">لا توجد قناة صالحة للتواصل حالياً.</p>}
        <button type="button" className="button button-outline" onClick={onClose}>إلغاء</button>
      </div>
    </dialog>
  );
}
