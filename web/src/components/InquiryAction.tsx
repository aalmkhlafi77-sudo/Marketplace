import { useEffect, useRef, useState } from 'react';
import InquiryDialog from './InquiryDialog';
import { buildInquiryUrl, type InquiryChannel, type InquiryContext } from '../lib/catalog';
import { useWhatsAppTemplate } from '../contexts/CustomizationContext';

export default function InquiryAction({
  channels,
  context,
  label = 'استفسار',
  className = 'btn ghost',
}: {
  channels: InquiryChannel[];
  context: InquiryContext;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const whatsappTemplate = useWhatsAppTemplate();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const canInquire = Boolean(buildInquiryUrl(channels, context, '', undefined, whatsappTemplate));

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  if (!canInquire) return null;
  return (
    <>
      <button ref={triggerRef} className={className} type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <InquiryDialog open onClose={() => setOpen(false)} channels={channels} context={context} whatsappTemplate={whatsappTemplate} />}
    </>
  );
}
