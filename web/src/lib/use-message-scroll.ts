import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** View-only scroll intent. Polling, delivery and read authorization stay in their existing owners. */
export function useMessageScroll(conversationKey: string, lastMessageId: string | undefined) {
  const streamRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const [atLatest, setAtLatest] = useState(true);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const scrollToLatest = useCallback(() => {
    followLatest.current = true;
    setAtLatest(true);
    setHasNewMessages(false);
    const stream = streamRef.current;
    if (stream && Math.abs(stream.scrollHeight - stream.clientHeight - stream.scrollTop) > 1) {
      // scrollIntoView also scrolls hidden ancestors and the outer page.
      stream.scrollTop = stream.scrollHeight;
    }
  }, []);
  const onScroll = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const nearBottom = stream.scrollHeight - stream.clientHeight - stream.scrollTop <= 64;
    followLatest.current = nearBottom;
    setAtLatest(nearBottom);
    if (nearBottom) setHasNewMessages(false);
  }, []);

  useLayoutEffect(() => { scrollToLatest(); }, [conversationKey, scrollToLatest]);
  useLayoutEffect(() => {
    if (followLatest.current) scrollToLatest();
    else if (lastMessageId) setHasNewMessages(true);
  }, [conversationKey, lastMessageId, scrollToLatest]);

  useLayoutEffect(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const frameWindow = stream.ownerDocument.defaultView ?? window;
    let frame = 0;
    const resize = new frameWindow.ResizeObserver(() => {
      frameWindow.cancelAnimationFrame(frame);
      frame = frameWindow.requestAnimationFrame(() => {
        if (followLatest.current) scrollToLatest();
      });
    });
    resize.observe(stream);
    if (stream.firstElementChild) resize.observe(stream.firstElementChild);
    return () => { resize.disconnect(); frameWindow.cancelAnimationFrame(frame); };
  }, [conversationKey, Boolean(lastMessageId), scrollToLatest]);
  return { streamRef, onScroll, scrollToLatest, atLatest, hasNewMessages };
}
