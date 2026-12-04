import { formatNumber } from '../lib/catalog';

const STAR_PATH =
  'M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.35L12 17.04l-5.7 3 1.09-6.35-4.61-4.49 6.37-.93L12 2.5z';

export function StarRow({
  rating,
  size = 15,
}: {
  rating: number;
  size?: number;
}) {
  return (
    <span className="star-row" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = rating >= star - 0.25;
        const half = !filled && rating >= star - 0.75;
        return (
          <svg
            key={star}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={`star-icon${filled ? ' is-filled' : half ? ' is-half' : ''}`}
            focusable="false"
          >
            <path d={STAR_PATH} />
          </svg>
        );
      })}
    </span>
  );
}

export function StarRatingBadge({
  avg,
  count,
  showEmpty = false,
  compact = false,
}: {
  avg: number | null | undefined;
  count: number | null | undefined;
  showEmpty?: boolean;
  compact?: boolean;
}) {
  const safeCount = count ?? 0;
  if (safeCount <= 0 || avg === null || avg === undefined) {
    if (!showEmpty) return null;
    return <span className="rating-empty-label">لا توجد تقييمات بعد</span>;
  }

  return (
    <span
      className={`rating-badge${compact ? ' is-compact' : ''}`}
      aria-label={`التقييم ${avg} من 5 بناءً على ${safeCount} تقييم`}
    >
      <StarRow rating={avg} size={compact ? 13 : 15} />
      <strong className="rating-score">{avg.toFixed(1)}</strong>
      <span className="rating-count">({formatNumber(safeCount)})</span>
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const labels = ['', 'ضعيف جداً', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'];
  return (
    <div className="star-input-group" role="radiogroup" aria-label="اختر التقييم من 1 إلى 5 نجوم">
      {[1, 2, 3, 4, 5].map((score) => {
        const active = score <= value;
        return (
          <button
            key={score}
            type="button"
            role="radio"
            aria-checked={value === score}
            aria-label={`${score} من 5 — ${labels[score]}`}
            title={`${score} من 5 — ${labels[score]}`}
            className={`star-input-btn${active ? ' is-active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(score)}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" focusable="false">
              <path d={STAR_PATH} />
            </svg>
          </button>
        );
      })}
      {value >= 1 && <span className="star-input-caption">{labels[value]}</span>}
    </div>
  );
}
