import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';

export function useUnreadMessages(userId: string | null, background: boolean) {
  const [snapshot, setSnapshot] = useState<{ userId: string; count: number } | null>(null);
  const current = useRef<string | null>(userId);
  current.current = userId;
  const pending = useRef<{ userId: string; work: Promise<void> } | null>(null);
  const refresh = useCallback(() => {
    if (!userId) return Promise.resolve();
    if (pending.current?.userId === userId) return pending.current.work;
    const work = api<{ count: number }>('GET', '/api/messages/unread-count')
      .then(({ count }) => { if (current.current === userId) setSnapshot({ userId, count }); })
      .finally(() => { if (pending.current?.work === work) pending.current = null; });
    pending.current = { userId, work };
    return work;
  }, [userId]);

  useEffect(() => {
    if (!userId || !background) return;
    const mobile = window.matchMedia('(max-width: 768px)');
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      if (mobile.matches && !document.hidden) void refresh().catch(() => undefined);
      if (active && mobile.matches) timer = setTimeout(update, 15000);
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    mobile.addEventListener('change', update);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
      mobile.removeEventListener('change', update);
    };
  }, [background, refresh, userId]);

  return { count: snapshot?.userId === userId ? snapshot.count : 0, refresh };
}
