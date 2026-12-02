import type { CSSProperties } from 'react';

export default function AnnouncementTicker({
  text,
  speedSeconds = '20',
  pauseOnHover = true,
  sectionClass = '',
  sectionStyle,
  topPinned = false,
}: {
  text: string;
  speedSeconds?: string;
  pauseOnHover?: boolean;
  sectionClass?: string;
  sectionStyle?: CSSProperties;
  topPinned?: boolean;
}) {
  const cleanText = text.trim();
  if (!cleanText) return null;

  const segments = cleanText
    .split(/\s*[•◆|]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const unitItems = segments.length > 0 ? segments : [cleanText];
  const repeatCount = cleanText.length < 70 ? 6 : cleanText.length < 140 ? 4 : 3;
  const repeatedItems = Array.from({ length: repeatCount }, () => unitItems).flat();
  const parsedSpeed = Math.max(6, Number(speedSeconds) || 20);

  const renderGroup = (groupKey: string) => (
    <div className="ticker-group" key={groupKey}>
      {repeatedItems.map((item, index) => (
        <span className="ticker-segment" key={`${groupKey}:${index}`}>
          <span className="ticker-text">{item}</span>
          <span className="ticker-sep" aria-hidden="true">◆</span>
        </span>
      ))}
    </div>
  );

  return (
    <section
      className={`${sectionClass ? `${sectionClass} ` : ''}custom-announcement-ticker${pauseOnHover ? ' pause-on-hover' : ''}${topPinned ? ' is-top-pinned' : ''}`}
      style={sectionStyle}
      aria-label="إعلان متحرك"
    >
      <span className="sr-only">{cleanText}</span>
      <div
        className="custom-announcement-ticker-track"
        aria-hidden="true"
        style={{ '--ticker-duration': `${parsedSpeed}s`, animationDuration: `${parsedSpeed}s` } as CSSProperties}
      >
        {renderGroup('g1')}
        {renderGroup('g2')}
      </div>
    </section>
  );
}
