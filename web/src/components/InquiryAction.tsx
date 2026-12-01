import { useEffect, useRef, useState } from 'react';
import InquiryDialog from './InquiryDialog';
import { buildInquiryUrl, type InquiryChannel, type InquiryContext } from '../lib/catalog';
import { useWhatsAppTemplate } from '../contexts/CustomizationContext';

export default function InquiryAction({
  channels,
  context,
  label = 'استفسار',
  className = 'btn ghost',
  disabled = false,
}: {
  channels: InquiryChannel[];
  context: InquiryContext;
  label?: string;
  className?: string;
  disabled?: boolean;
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

  const hasWhatsapp = channels.some((channel) => channel.type === 'whatsapp');
  if (!canInquire) return null;
  return (
    <>
      <button
        ref={triggerRef}
        className={className}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {hasWhatsapp ? (
          <svg
            className="inquiry-wa-icon"
            width={19}
            height={19}
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M12.04 2a9.93 9.93 0 0 0-8.44 15.17L2 22l4.97-1.56A9.93 9.93 0 1 0 12.04 2Zm0 18.14a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-2.95.92.95-2.88-.2-.31A8.22 8.22 0 1 1 12.04 20.14Zm4.51-6.16c-.25-.12-1.47-.72-1.7-.8-.22-.09-.39-.13-.55.12-.17.25-.64.8-.78.96-.14.17-.29.19-.54.06a6.75 6.75 0 0 1-1.99-1.23 7.42 7.42 0 0 1-1.38-1.71c-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.12-.55-1.34-.76-1.83-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.13.17 1.75 2.67 4.24 3.74.59.26 1.06.41 1.42.53.6.19 1.14.16 1.57.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.07-.1-.23-.17-.48-.29Z" />
          </svg>
        ) : (
          <svg
            className="inquiry-wa-icon"
            width={19}
            height={19}
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V7a2 2 0 0 1 2-2Z" />
          </svg>
        )}
        <span>{label}</span>
      </button>
      {open && (
        <InquiryDialog
          open
          onClose={() => setOpen(false)}
          channels={channels}
          context={context}
          whatsappTemplate={whatsappTemplate}
        />
      )}
    </>
  );
}
