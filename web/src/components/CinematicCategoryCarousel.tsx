import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { categoryBrowseHref } from '../lib/navigation';

export interface CategoryCarouselItem {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  imagePath: string | null;
}

export default function CinematicCategoryCarousel({
  categories,
  label,
  itemsPerView = 5,
  gap = 20,
  intervalSeconds = 8,
  autoplay = true,
  variant = 'default',
  circleSize,
}: {
  categories: CategoryCarouselItem[];
  label: string;
  itemsPerView?: number;
  gap?: number;
  intervalSeconds?: number;
  autoplay?: boolean;
  variant?: 'default' | 'hero-overlay';
  circleSize?: number;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const setWidthRef = useRef(0);
  const dragStartXRef = useRef<number | null>(null);
  const dragBaseOffsetRef = useRef(0);
  const draggedRef = useRef(false);
  const resetDragRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resetDragRef.current) clearTimeout(resetDragRef.current); }, []);

  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const frameWindow = viewport.ownerDocument.defaultView ?? window;
    let resizeFrame = 0;
    const measure = () => {
      const width = viewport.clientWidth;
      const nextWidth = `${width}px`;
      const nextItems = String(Math.min(itemsPerView, width <= 620 ? 3 : width <= 1024 ? 4 : itemsPerView));
      if (viewport.style.getPropertyValue('--cat-viewport-width') !== nextWidth) viewport.style.setProperty('--cat-viewport-width', nextWidth);
      if (viewport.style.getPropertyValue('--cat-visible-items') !== nextItems) viewport.style.setProperty('--cat-visible-items', nextItems);
      if (variant === 'hero-overlay') {
        const carousel = viewport.parentElement;
        const circle = viewport.querySelector<HTMLElement>('.cinematic-cat-circle');
        if (carousel && circle) {
          const bounds = circle.getBoundingClientRect();
          const center = `${bounds.top - carousel.getBoundingClientRect().top + bounds.height / 2}px`;
          if (carousel.style.getPropertyValue('--cat-circle-center') !== center) carousel.style.setProperty('--cat-circle-center', center);
        }
      }
    };
    measure();
    // Writing sizing variables inside ResizeObserver can trigger another layout delivery.
    // Batch changes into the element's own frame, including the customization iframe.
    const observer = new frameWindow.ResizeObserver(() => {
      frameWindow.cancelAnimationFrame(resizeFrame);
      resizeFrame = frameWindow.requestAnimationFrame(measure);
    });
    observer.observe(viewport);
    return () => { observer.disconnect(); frameWindow.cancelAnimationFrame(resizeFrame); };
  }, [itemsPerView, circleSize, variant]);

  const canLoop = categories.length >= 2 && !reducedMotion && (autoplay || categories.length > itemsPerView);
  const repeatSets = canLoop ? (categories.length <= 4 ? 4 : 3) : 1;
  const renderedItems = Array.from({ length: repeatSets }, (_, setIdx) =>
    categories.map((cat) => ({ cat, key: `${setIdx}:${cat.id}`, copy: setIdx > 0 })),
  ).flat();

  const applyTransform = () => {
    const track = trackRef.current;
    if (!track) return;
    const w = setWidthRef.current;
    if (w <= 0) return;
    let next = offsetRef.current % w;
    if (next < 0) next += w;
    offsetRef.current = next;
    const isRtl = getComputedStyle(track).direction === 'rtl';
    track.style.transform = `translate3d(${isRtl ? next : -next}px, 0, 0)`;
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !canLoop) {
      if (track) track.style.transform = '';
      setWidthRef.current = 0;
      return;
    }

    const measure = () => {
      const firstSetItem = track.children.item(0) as HTMLElement | null;
      const secondSetItem = track.children.item(categories.length) as HTMLElement | null;
      if (firstSetItem && secondSetItem) {
        const delta = Math.abs(secondSetItem.offsetLeft - firstSetItem.offsetLeft);
        if (delta > 0) {
          setWidthRef.current = delta;
          applyTransform();
          return;
        }
      }
      setWidthRef.current = track.scrollWidth / repeatSets;
      applyTransform();
    };

    measure();
    const frameWindow = track.ownerDocument.defaultView ?? window;
    let resizeFrame = 0;
    const ro = new frameWindow.ResizeObserver(() => {
      frameWindow.cancelAnimationFrame(resizeFrame);
      resizeFrame = frameWindow.requestAnimationFrame(measure);
    });
    ro?.observe(track);
    if (viewportRef.current) ro?.observe(viewportRef.current);
    return () => { ro.disconnect(); frameWindow.cancelAnimationFrame(resizeFrame); };
  }, [categories.length, repeatSets, canLoop, itemsPerView, gap]);

  useEffect(() => {
    if (!canLoop || !autoplay || hovered || dragging) return;
    let rafId = 0;
    let lastTime = performance.now();
    // Derive smooth px/sec from intervalSeconds (lower interval => slightly brisker glide)
    const speedPxPerSec = Math.max(24, Math.min(68, 280 / Math.max(intervalSeconds, 3)));

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      if (setWidthRef.current > 0) {
        offsetRef.current += speedPxPerSec * dt;
        applyTransform();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [canLoop, autoplay, hovered, dragging, intervalSeconds]);

  const stepBy = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    if (!canLoop) { viewportRef.current?.scrollBy({ left: direction * (getComputedStyle(track).direction === 'rtl' ? -1 : 1) * ((track.children.item(0) as HTMLElement | null)?.offsetWidth ?? 160), behavior: reducedMotion ? 'instant' : 'smooth' }); return; }
    const itemNode = track.children.item(0) as HTMLElement | null;
    const step = (itemNode?.getBoundingClientRect().width ?? 160) + gap;
    offsetRef.current += direction * step;
    applyTransform();
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canLoop || e.button !== 0) return;
    dragStartXRef.current = e.clientX;
    dragBaseOffsetRef.current = offsetRef.current;
    draggedRef.current = false;
    setDragging(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || dragStartXRef.current === null || !trackRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 5) {
      draggedRef.current = true;
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    }
    const isRtl = getComputedStyle(trackRef.current).direction === 'rtl';
    offsetRef.current = dragBaseOffsetRef.current + (isRtl ? dx : -dx);
    applyTransform();
  };

  const endDrag = () => {
    dragStartXRef.current = null;
    setDragging(false);
    if (resetDragRef.current) clearTimeout(resetDragRef.current);
    resetDragRef.current = setTimeout(() => {
      draggedRef.current = false;
    }, 60);
  };

  if (!categories.length) return null;

  const isSparseStatic = !canLoop || (!autoplay && categories.length <= itemsPerView);
  const style = {
    '--cat-items': Math.max(itemsPerView, 2),
    '--cat-gap': `${gap}px`,
    ...(circleSize ? { '--cat-circle-size': `${circleSize}px` } : {}),
  } as CSSProperties;

  return (
    <div
      className={`cinematic-cat-carousel${variant === 'hero-overlay' ? ' is-hero-overlay' : ''}`}
      style={style}
      role="region"
      aria-label={label}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        endDrag();
      }}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(false);
      }}
    >
      {categories.length > 1 && (
        <div className="cinematic-cat-controls">
          <button
            type="button"
            className="cinematic-cat-arrow"
            aria-label={`${label} — السابق`}
            onClick={() => stepBy(-1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="cinematic-cat-arrow"
            aria-label={`${label} — التالي`}
            onClick={() => stepBy(1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m15 6-6 6 6 6" />
            </svg>
          </button>
        </div>
      )}

      <div
        ref={viewportRef}
        className={`cinematic-cat-viewport${isSparseStatic ? ' is-static-centered' : ''}${dragging ? ' is-dragging' : ''}`}
        style={!canLoop ? { overflowX: 'auto' } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={trackRef}
          className={`cinematic-cat-track${reducedMotion ? ' is-reduced-motion' : ''}`}
        >
          {renderedItems.map(({ cat, key, copy }) => (
            <div className="cinematic-cat-item" key={key} aria-hidden={copy || undefined}>
              <Link
                className="cinematic-cat-link"
                to={categoryBrowseHref(cat.slug)}
                draggable={false}
                tabIndex={copy ? -1 : undefined}
                onClick={(e) => {
                  if (draggedRef.current) e.preventDefault();
                }}
              >
                <div className="cinematic-cat-circle">
                  {cat.imagePath && !failedImages[cat.id] ? (
                    <img
                      src={cat.imagePath.startsWith('/') || cat.imagePath.startsWith('http') ? cat.imagePath : `/${cat.imagePath}`}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      onError={() => setFailedImages((prev) => (prev[cat.id] ? prev : { ...prev, [cat.id]: true }))}
                    />
                  ) : (
                    <span className="cinematic-cat-fallback" aria-hidden="true">
                      {cat.icon || cat.name.slice(0, 1)}
                    </span>
                  )}
                </div>
                <span className="cinematic-cat-title">{cat.name}</span>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
