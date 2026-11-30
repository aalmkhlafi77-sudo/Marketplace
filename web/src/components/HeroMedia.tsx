import { useEffect, useState } from 'react';

export interface HeroMediaItem { type: 'image' | 'video'; path: string; alt: string; poster?: string | null }

export default function HeroMedia({
  items,
  legacyImage,
  mode,
  intervalSeconds = 8,
}: {
  items: HeroMediaItem[];
  legacyImage?: string | null;
  mode: 'split' | 'background' | 'carousel';
  intervalSeconds?: number;
}) {
  const slides = items.length ? items : legacyImage ? [{ type: 'image' as const, path: legacyImage, alt: '' }] : [];
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => setActive((current) => Math.min(current, Math.max(0, slides.length - 1))), [slides.length]);
  useEffect(() => {
    if (mode !== 'carousel' || slides.length < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % slides.length), intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [mode, slides.length, paused, intervalSeconds]);
  if (!slides.length) return null;
  const item = slides[active]!;
  const change = (delta: -1 | 1) => setActive((current) => (current + delta + slides.length) % slides.length);
  return <div className={`custom-hero-media custom-hero-media-${mode}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}>
    {item.type === 'video' ? <video className="custom-hero-media-content" src={item.path} poster={item.poster ?? undefined} aria-label={item.alt || 'فيديو الهيرو'} autoPlay muted loop playsInline controls /> : <img className="custom-hero-media-content" src={item.path} alt={item.alt} />}
    {slides.length > 1 && <div className="custom-hero-media-controls"><button type="button" aria-label="الوسيط السابق" onClick={() => change(-1)}>‹</button><span aria-live="polite" dir="ltr">{active + 1} / {slides.length}</span><button type="button" aria-label="الوسيط التالي" onClick={() => change(1)}>›</button></div>}
  </div>;
}
