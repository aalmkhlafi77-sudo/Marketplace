import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export default function CarouselRail({
  children,
  label,
  itemsPerView = 4,
  gap = 16,
  intervalSeconds = 8,
  autoplay = false,
}: {
  children: ReactNode;
  label: string;
  itemsPerView?: number;
  gap?: number;
  intervalSeconds?: number;
  autoplay?: boolean;
}) {
  const items = Children.toArray(children);
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => setActive((value) => Math.min(value, Math.max(items.length - 1, 0))), [items.length]);

  useEffect(() => {
    if (!autoplay || paused || items.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setActive((current) => {
        const next = (current + 1) % items.length;
        const node = trackRef.current?.children.item(next);
        if (node instanceof HTMLElement) node.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return next;
      });
    }, intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [autoplay, paused, items.length, intervalSeconds]);

  if (items.length === 0) return null;
  const style = { '--carousel-items': itemsPerView, '--carousel-gap': `${gap}px` } as CSSProperties;
  if (items.length === 1) {
    return (
      <div className="custom-carousel-single" role="group" aria-label={label} style={style}>
        <div className="custom-carousel-single-item">{items[0]}</div>
      </div>
    );
  }

  const move = (delta: -1 | 1) => {
    const next = (active + delta + items.length) % items.length;
    const node = trackRef.current?.children.item(next);
    if (node instanceof HTMLElement) node.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    setActive(next);
  };

  return (
    <section
      className="custom-carousel"
      aria-label={label}
      style={style}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div className="custom-carousel-controls">
        <button type="button" aria-label={`${label} — العنصر السابق`} onClick={() => move(-1)} disabled={items.length < 2}>‹</button>
        <span className="custom-carousel-counter" aria-live="polite" dir="ltr">{active + 1} / {items.length}</span>
        <button type="button" aria-label={`${label} — العنصر التالي`} onClick={() => move(1)} disabled={items.length < 2}>›</button>
      </div>
      <div className="custom-carousel-viewport">
        <div className="custom-carousel-track" ref={trackRef}>{items}</div>
      </div>
    </section>
  );
}
