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
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => setActive((current) => Math.min(current, Math.max(0, slides.length - 1))), [slides.length]);

  useEffect(() => {
    if (mode !== 'carousel' || slides.length < 2 || paused || reducedMotion) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % slides.length), intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [mode, slides.length, paused, intervalSeconds, reducedMotion]);

  if (!slides.length) return null;

  const change = (delta: -1 | 1) => setActive((current) => (current + delta + slides.length) % slides.length);

  return (
    <div
      className={`custom-hero-media custom-hero-media-${mode}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div className="custom-hero-media-stage">
        {slides.map((slide, index) => {
          const isCurrent = index === active;
          const slideKey = `${slide.path}:${index}`;
          const isFailed = Boolean(failedSlides[slideKey]);
          return (
            <div
              key={slideKey}
              className={`custom-hero-slide${isCurrent ? ' is-active' : ''}`}
              aria-hidden={!isCurrent}
            >
              {slide.type === 'video' ? (
                <video
                  className="custom-hero-media-content"
                  src={slide.path}
                  poster={slide.poster ?? undefined}
                  aria-label={slide.alt || 'فيديو الهيرو'}
                  autoPlay={isCurrent}
                  muted
                  loop
                  playsInline
                  controls={mode === 'split'}
                />
              ) : !isFailed ? (
                <img
                  className="custom-hero-media-content"
                  src={slide.path}
                  alt={slide.alt}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  onError={() => setFailedSlides((prev) => (prev[slideKey] ? prev : { ...prev, [slideKey]: true }))}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {slides.length > 1 && (
        <div className="custom-hero-media-controls" role="group" aria-label="التحكم في وسائط الواجهة">
          <button type="button" aria-label="الوسيط السابق" onClick={() => change(-1)}>‹</button>
          <div className="custom-hero-dots">
            {slides.map((slide, index) => (
              <button
                key={`dot:${slide.path}:${index}`}
                type="button"
                className={`custom-hero-dot${index === active ? ' is-active' : ''}`}
                aria-label={`عرض الشريحة ${index + 1}`}
                aria-current={index === active ? 'true' : undefined}
                onClick={() => setActive(index)}
              />
            ))}
          </div>
          <span className="custom-hero-counter" aria-live="polite" dir="ltr">{active + 1} / {slides.length}</span>
          <button type="button" aria-label="الوسيط التالي" onClick={() => change(1)}>›</button>
        </div>
      )}
    </div>
  );
}
