import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { formatNumber } from '../lib/catalog';

export interface PromoBannerSlide {
  id: string;
  enabled: boolean;
  image: string | null;
  title: string;
  body: string;
  actionLabel: string;
  actionPath: string | null;
}

export default function CinematicPromoSlider({
  slides,
  label,
  itemsPerView = 1,
  gap = 16,
  intervalSeconds = 7,
  autoplay = true,
}: {
  slides: PromoBannerSlide[];
  label: string;
  itemsPerView?: number;
  gap?: number;
  intervalSeconds?: number;
  autoplay?: boolean;
}) {
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const pointerStartXRef = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const enabledSlides = slides.filter((s) => s.enabled);
  const effectivePerView = Math.max(1, Math.min(itemsPerView, enabledSlides.length || 1));
  const maxStart = Math.max(0, enabledSlides.length - effectivePerView);

  useEffect(() => {
    setActive((curr) => (curr > maxStart ? 0 : curr));
  }, [maxStart]);

  useEffect(() => {
    if (!autoplay || hovered || reducedMotion || enabledSlides.length <= effectivePerView) return;
    const timer = window.setInterval(() => {
      setActive((curr) => (curr >= maxStart ? 0 : curr + 1));
    }, Math.max(intervalSeconds, 3) * 1000);
    return () => window.clearInterval(timer);
  }, [autoplay, hovered, reducedMotion, enabledSlides.length, effectivePerView, maxStart, intervalSeconds]);

  if (!enabledSlides.length) return null;

  const goTo = (index: number) => {
    if (enabledSlides.length <= effectivePerView) return;
    if (index < 0) setActive(maxStart);
    else if (index > maxStart) setActive(0);
    else setActive(index);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || enabledSlides.length <= effectivePerView) return;
    pointerStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    pointerStartXRef.current = null;
    if (Math.abs(dx) < 40) return;
    const isRtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    if (isRtl) goTo(dx > 0 ? active + 1 : active - 1);
    else goTo(dx < 0 ? active + 1 : active - 1);
  };

  const style = {
    '--promo-per-view': effectivePerView,
    '--promo-gap': `${gap}px`,
    '--promo-offset-index': active,
  } as CSSProperties;

  const isSingleStage = effectivePerView === 1;
  const pageCount = maxStart + 1;

  return (
    <div
      className={`cinematic-promo-slider${isSingleStage ? ' is-heroic-banner' : ' is-multi-banner'}`}
      style={style}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(false);
      }}
    >
      <div
        className="cinematic-promo-viewport"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <div className="cinematic-promo-track">
          {enabledSlides.map((slide, index) => {
            const hasCopy = Boolean(slide.title?.trim() || slide.body?.trim() || (slide.actionLabel?.trim() && slide.actionPath));
            const mediaSrc = slide.image ? (slide.image.startsWith('/') ? slide.image : `/${slide.image}`) : null;
            return (
              <article
                className={`cinematic-promo-slide${mediaSrc ? ' has-media' : ' no-media'}${hasCopy ? ' has-copy' : ' media-only'}`}
                key={slide.id || index}
                aria-hidden={index < active || index >= active + effectivePerView}
                inert={index < active || index >= active + effectivePerView}
              >
                {mediaSrc && (
                  <img
                    className="cinematic-promo-bg"
                    src={mediaSrc}
                    alt={slide.title || label}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    draggable={false}
                  />
                )}
                {mediaSrc && hasCopy && <span className="cinematic-promo-scrim" aria-hidden="true" />}
                {hasCopy && (
                  <div className="cinematic-promo-content">
                    {slide.title && <h3>{slide.title}</h3>}
                    {slide.body && <p>{slide.body}</p>}
                    {slide.actionLabel && slide.actionPath && (
                      <Link className="button cinematic-promo-cta" to={slide.actionPath}>
                        <span>{slide.actionLabel}</span>
                        <span aria-hidden="true">←</span>
                      </Link>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {pageCount > 1 && (
          <>
            <button
              type="button"
              className="cinematic-promo-nav is-prev"
              aria-label={`${label} — الشريحة السابقة`}
              onClick={() => goTo(active - 1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
            <button
              type="button"
              className="cinematic-promo-nav is-next"
              aria-label={`${label} — الشريحة التالية`}
              onClick={() => goTo(active + 1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>

            <div className="cinematic-promo-dots" role="tablist" aria-label="شرائح العرض">
              {Array.from({ length: pageCount }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={active === i}
                  aria-label={`شريحة ${formatNumber(i + 1)} من ${formatNumber(pageCount)}`}
                  className={`cinematic-promo-dot${active === i ? ' is-active' : ''}`}
                  onClick={() => setActive(i)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
