import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { formatNumber } from '../lib/catalog';

export interface ProductMediaItem {
  path: string;
  position: number;
  colorValue: string | null;
  variantId: string | null;
}

function isVideoAsset(path: string): boolean {
  return /\.(mp4|webm|ogg)$/i.test(path);
}

export default function ProductGallery({
  title,
  images,
  activeColor,
  activeVariantId,
}: {
  title: string;
  images: ProductMediaItem[];
  activeColor?: string | null;
  activeVariantId?: string | null;
}) {
  const uniqueImages = useMemo(() => {
    const seen = new Set<string>();
    const list: ProductMediaItem[] = [];
    for (const item of images) {
      if (!item.path || seen.has(item.path)) continue;
      seen.add(item.path);
      list.push(item);
    }
    return list;
  }, [images]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const stageTriggerRef = useRef<HTMLButtonElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);

  // Sync stage image when user selects a variant or color that has a linked asset
  useLayoutEffect(() => {
    if (!uniqueImages.length) {
      setSelectedIndex(0);
      return;
    }
    if (activeVariantId) {
      const exactVariantIdx = uniqueImages.findIndex((img) => img.variantId === activeVariantId);
      if (exactVariantIdx >= 0) {
        setSelectedIndex(exactVariantIdx);
        return;
      }
    }
    if (activeColor) {
      const colorIdx = uniqueImages.findIndex((img) => img.colorValue === activeColor);
      if (colorIdx >= 0) {
        setSelectedIndex(colorIdx);
        return;
      }
    }
    setSelectedIndex((curr) => (curr < uniqueImages.length ? curr : 0));
  }, [uniqueImages, activeColor, activeVariantId]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lightboxRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const items = [...(lightboxRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]') ?? [])];
        const first = items[0], last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
      if (e.key === 'Escape') {
        setLightboxOpen(false);
        setZoomed(false);
        stageTriggerRef.current?.focus();
      } else if (e.key === 'ArrowRight' && uniqueImages.length > 1) {
        const isRtl = document.documentElement.dir === 'rtl';
        setSelectedIndex((curr) => (curr + (isRtl ? -1 : 1) + uniqueImages.length) % uniqueImages.length);
      } else if (e.key === 'ArrowLeft' && uniqueImages.length > 1) {
        const isRtl = document.documentElement.dir === 'rtl';
        setSelectedIndex((curr) => (curr + (isRtl ? 1 : -1) + uniqueImages.length) % uniqueImages.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown); stageTriggerRef.current?.focus(); };
  }, [lightboxOpen, uniqueImages.length]);

  const step = (delta: -1 | 1) => {
    if (uniqueImages.length <= 1) return;
    setSelectedIndex((curr) => (curr + delta + uniqueImages.length) % uniqueImages.length);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (uniqueImages.length <= 1) return;
    touchStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || uniqueImages.length <= 1) return;
    const dx = e.clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) < 42) return;
    const isRtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    if (isRtl) step(dx > 0 ? 1 : -1);
    else step(dx < 0 ? 1 : -1);
  };

  const activeItem = uniqueImages[selectedIndex] ?? uniqueImages[0] ?? null;
  const activeSrc = activeItem ? (activeItem.path.startsWith('/') ? activeItem.path : `/${activeItem.path}`) : null;

  return (
    <div className={`pdp-gallery${uniqueImages.length <= 1 ? ' is-single-media' : ''}`}>
      {uniqueImages.length > 1 && (
        <div className="pdp-thumb-rail" role="group" aria-label="معرض صور المنتج">
          {uniqueImages.map((img, idx) => {
            const thumbSrc = img.path.startsWith('/') ? img.path : `/${img.path}`;
            const isVideo = isVideoAsset(img.path);
            return (
              <button
                key={`${img.path}-${idx}`}
                type="button"
                className={`pdp-thumb pdp-thumb-btn${idx === selectedIndex ? ' is-selected is-active' : ''}`}
                aria-label={`عرض وسائط ${formatNumber(idx + 1)} من ${formatNumber(uniqueImages.length)}${img.colorValue ? ` — ${img.colorValue}` : ''}`}
                aria-pressed={idx === selectedIndex}
                onClick={() => setSelectedIndex(idx)}
              >
                {isVideo ? (
                  <span className="pdp-thumb-video-badge" aria-hidden="true">▶</span>
                ) : (
                  <img src={thumbSrc} alt="" loading={idx > 3 ? 'lazy' : 'eager'} />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div
        className="pdp-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        {activeSrc ? (
          isVideoAsset(activeItem!.path) ? (
            <video className="pdp-stage-media" src={activeSrc} controls playsInline />
          ) : (
            <button
              ref={stageTriggerRef}
              type="button"
              className="pdp-stage-zoom-trigger pdp-stage-trigger"
              aria-label={`تكبير صورة ${title}`}
              onClick={() => {
                setZoomed(false);
                setLightboxOpen(true);
              }}
            >
              <img className="pdp-stage-media" src={activeSrc} alt={title} />
              <span className="pdp-zoom-badge pdp-stage-zoom-btn" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" focusable="false">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5M11 8.5v5M8.5 11h5" />
                </svg>
                <span>تكبير</span>
              </span>
            </button>
          )
        ) : (
          <div className="pdp-stage-empty" role="img" aria-label="لا تتوفر صورة لهذا المنتج">
            <span aria-hidden="true">M</span>
            <small>لا توجد صورة متاحة لهذا المنتج</small>
          </div>
        )}

        {uniqueImages.length > 1 && (
          <>
            <button
              type="button"
              className="pdp-stage-arrow pdp-stage-nav is-prev"
              aria-label="الصورة السابقة"
              onClick={() => step(-1)}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
            <button
              type="button"
              className="pdp-stage-arrow pdp-stage-nav is-next"
              aria-label="الصورة التالية"
              onClick={() => step(1)}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>
            <span className="pdp-stage-counter" dir="ltr">
              {formatNumber(selectedIndex + 1)} / {formatNumber(uniqueImages.length)}
            </span>
          </>
        )}
      </div>

      {lightboxOpen && activeSrc && !isVideoAsset(activeItem!.path) && (
        <div
          ref={lightboxRef}
          className="pdp-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`معاينة مكبرة: ${title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setLightboxOpen(false);
              setZoomed(false);
            }
          }}
        >
          <div className="pdp-lightbox-topbar">
            <span className="pdp-lightbox-count" dir="ltr">
              {formatNumber(selectedIndex + 1)} / {formatNumber(uniqueImages.length)}
            </span>
            <div className="pdp-lightbox-tools">
              <button
                type="button"
                className="pdp-lightbox-btn pdp-lightbox-tool"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'تصغير العرض' : 'تكبير إضافي'}
              >
                {zoomed ? '100%' : '175%'}
              </button>
              <button
                type="button"
                className="pdp-lightbox-btn pdp-lightbox-tool is-close pdp-lightbox-close"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomed(false);
                  stageTriggerRef.current?.focus();
                }}
                aria-label="إغلاق المعرض المكبر"
              >
                ×
              </button>
            </div>
          </div>

          <div
            className="pdp-lightbox-stage"
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
          >
            {uniqueImages.length > 1 && (
              <button
                type="button"
                className="pdp-lightbox-arrow pdp-lightbox-nav is-prev"
                aria-label="الصورة السابقة"
                onClick={() => step(-1)}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
            )}

            <img
              src={activeSrc}
              alt={title}
              className={`pdp-lightbox-img${zoomed ? ' is-zoomed' : ''}`}
              onClick={() => setZoomed((z) => !z)}
            />

            {uniqueImages.length > 1 && (
              <button
                type="button"
                className="pdp-lightbox-arrow pdp-lightbox-nav is-next"
                aria-label="الصورة التالية"
                onClick={() => step(1)}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
            )}
          </div>

          {uniqueImages.length > 1 && (
            <div className="pdp-lightbox-thumbs">
              {uniqueImages.map((img, idx) => (
                <button
                  key={`${img.path}-lb-${idx}`}
                  type="button"
                  className={`pdp-lightbox-thumb${idx === selectedIndex ? ' is-selected is-active' : ''}`}
                  aria-label={`صورة ${formatNumber(idx + 1)}`}
                  onClick={() => setSelectedIndex(idx)}
                >
                  <img src={img.path.startsWith('/') ? img.path : `/${img.path}`} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
