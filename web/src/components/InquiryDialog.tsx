import { useEffect, useRef, useState } from 'react';
import { buildInquiryUrl, type InquiryChannel, type InquiryContext } from '../lib/catalog';

export default function InquiryDialog({
  open, onClose, channels, context,
}: {
  open: boolean;
  onClose: () => void;
  channels: InquiryChannel[];
  context: InquiryContext;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [selectedType, setSelectedType] = useState(channels[0]?.type ?? '');
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const types = [...new Set(channels.map((channel) => channel.type))];
  const href = buildInquiryUrl(channels, context, note, selectedType);
  const label: Record<string, string> = { whatsapp: 'واتساب', phone: 'اتصال هاتفي', email: 'البريد الإلكتروني', url: 'موقع المتجر' };
  return (
    <dialog ref={dialogRef} className="inquiry-dialog" aria-labelledby="inquiry-title" onClose={onClose} onCancel={onClose}>
      <div className="inquiry-dialog-head">
        <div><span className="eyebrow">تواصل مباشر مع المتجر</span><h2 id="inquiry-title">استفسار عن {context.productTitle}</h2></div>
        <button type="button" className="icon-button" aria-label="إغلاق نافذة الاستفسار" onClick={onClose}>×</button>
      </div>
      <p className="muted small">سيتم فتح تطبيق أو موقع القناة المحددة. لا ينشئ الاستفسار طلباً ولا يحجز مخزوناً.</p>
      {types.length > 1 && <fieldset className="inquiry-channel-options"><legend>اختر قناة التواصل</legend>{types.map((type) => <label key={type}><input type="radio" name="inquiry-channel" value={type} checked={selectedType === type} onChange={() => setSelectedType(type)} />{label[type] ?? type}</label>)}</fieldset>}
      <label className="inquiry-note-label">أضف ملاحظة (اختياري)<textarea value={note} onChange={(event) => setNote(event.target.value.slice(0, 500))} maxLength={500} rows={4} placeholder="اكتب سؤالك أو تفاصيل اللون والمقاس المطلوب" /></label>
      <small className="field-help">{note.length}/500 حرفاً · سيتم تضمين رابط المنتج والاختيار الحالي.</small>
      <div className="btn-row inquiry-actions">
        {href ? <a className="button" href={href} target={href.startsWith('tel:') ? undefined : '_blank'} rel="noreferrer" onClick={onClose}>متابعة إلى {label[selectedType] ?? 'التواصل'}</a> : <p className="error" role="alert">لا توجد قناة صالحة للتواصل حالياً.</p>}
        <button type="button" className="button button-outline" onClick={onClose}>إلغاء</button>
      </div>
    </dialog>
  );
}
