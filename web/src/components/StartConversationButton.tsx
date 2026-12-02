import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, RequestError } from '../api';

export default function StartConversationButton({
  storeId,
  productId,
  variantId,
  className = 'button button-outline',
  disabled = false,
  label = 'مراسلة البائع',
}: {
  storeId: string;
  productId?: string;
  variantId?: string;
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openConversation() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ thread: { id: string } }>('POST', '/api/messages/threads', {
        kind: 'customer_vendor', storeId, ...(productId ? { productId } : {}), ...(variantId ? { variantId } : {}),
      });
      navigate(`/messages?thread=${encodeURIComponent(result.thread.id)}`);
    } catch (cause) {
      if (cause instanceof RequestError && cause.status === 401) {
        const params = new URLSearchParams({ storeId, ...(productId ? { productId } : {}), ...(variantId ? { variantId } : {}) });
        navigate(`/login?next=${encodeURIComponent(`/messages?${params.toString()}`)}`);
      } else {
        setError(cause instanceof Error ? cause.message : 'تعذر بدء المحادثة. حاول مرة أخرى.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <span className="message-vendor-action"><button className={className} type="button" onClick={() => void openConversation()} disabled={busy || disabled}>{busy ? 'جارٍ فتح المحادثة…' : label}</button>{error && <span role="alert" className="message-inline-error">{error}</span>}</span>;
}
