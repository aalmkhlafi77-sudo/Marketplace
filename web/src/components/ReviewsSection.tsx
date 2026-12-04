import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api, RequestError } from '../api';
import { formatNumber } from '../lib/catalog';
import { StarRatingBadge, StarRatingInput, StarRow } from './StarRating';

export interface ReviewItem {
  id: string;
  targetType: 'product' | 'store';
  productId: string | null;
  storeId: string | null;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  moderationStatus: string;
  isOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewsResponse {
  summary: {
    avg: number | null;
    count: number;
    breakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
  };
  reviews: ReviewItem[];
  myReview: ReviewItem | null;
  canReview: boolean;
  isOwnStore: boolean;
}

const REPORT_REASONS = [
  { value: 'spam', label: 'محتوى دعائي أو غير ذي صلة' },
  { value: 'offensive', label: 'ألفاظ مسيئة أو غير لائقة' },
  { value: 'misleading', label: 'معلومات مضللة' },
  { value: 'other', label: 'سبب آخر' },
];

function formatArabicDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(new Date(iso));
  } catch {
    return '';
  }
}

export default function ReviewsSection({
  targetType,
  targetId,
  targetName,
  currentUser,
  onSummaryChange,
}: {
  targetType: 'product' | 'store';
  targetId: string;
  targetName: string;
  currentUser: { id: string; role: string; displayName: string } | null;
  onSummaryChange?: (summary: { avg: number | null; count: number }) => void;
}) {
  const location = useLocation();
  const [data, setData] = useState<ReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportStatus, setReportStatus] = useState<Record<string, string>>({});

  const endpoint = targetType === 'product'
    ? `/api/products/${encodeURIComponent(targetId)}/reviews`
    : `/api/stores/${encodeURIComponent(targetId)}/reviews`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<ReviewsResponse>('GET', endpoint);
      setData(res);
      onSummaryChange?.({ avg: res.summary.avg, count: res.summary.count });
      if (res.myReview && !editing) {
        setRating(res.myReview.rating);
        setTitle(res.myReview.title);
        setComment(res.myReview.comment);
      }
    } catch {
      setError('تعذر تحميل التقييمات حالياً.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, editing, onSummaryChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    setFormMsg(null);
    try {
      if (data?.myReview) {
        await api('PATCH', `/api/reviews/${data.myReview.id}`, {
          rating,
          title: title.trim(),
          comment: comment.trim(),
        });
        setEditing(false);
        setFormMsg({ tone: 'ok', text: 'تم تحديث تقييمك بنجاح.' });
      } else {
        await api('POST', endpoint, {
          rating,
          title: title.trim(),
          comment: comment.trim(),
        });
        setFormMsg({ tone: 'ok', text: 'شكراً لك! تم نشر تقييمك.' });
      }
      await load();
    } catch (err) {
      const msg = err instanceof RequestError ? err.message : 'تعذر حفظ التقييم.';
      setFormMsg({ tone: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteMyReview(reviewId: string) {
    setSubmitting(true);
    setFormMsg(null);
    try {
      await api('DELETE', `/api/reviews/${reviewId}`);
      setEditing(false);
      setRating(5);
      setTitle('');
      setComment('');
      setFormMsg({ tone: 'ok', text: 'تم حذف تقييمك.' });
      await load();
    } catch {
      setFormMsg({ tone: 'error', text: 'تعذر حذف التقييم.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReport(reviewId: string) {
    try {
      await api('POST', `/api/reviews/${reviewId}/report`, {
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportingId(null);
      setReportDetails('');
      setReportStatus((prev) => ({ ...prev, [reviewId]: 'تم استلام البلاغ لمراجعته.' }));
    } catch (err) {
      const msg = err instanceof RequestError ? err.message : 'تعذر إرسال البلاغ.';
      setReportStatus((prev) => ({ ...prev, [reviewId]: msg }));
    }
  }

  const summary = data?.summary;
  const totalCount = summary?.count ?? 0;

  return (
    <section className="reviews-section" aria-labelledby="reviews-section-title">
      <div className="reviews-section-head">
        <div>
          <span className="eyebrow">آراء العملاء</span>
          <h2 id="reviews-section-title">
            {targetType === 'product' ? `تقييمات ${targetName}` : `تقييمات متجر ${targetName}`}
          </h2>
        </div>
        {summary && <StarRatingBadge avg={summary.avg} count={summary.count} showEmpty />}
      </div>

      {loading && !data ? (
        <div className="reviews-loading" role="status">جارٍ تحميل التقييمات…</div>
      ) : error ? (
        <div className="state-panel state-error" role="alert">
          <p>{error}</p>
          <button type="button" className="button button-outline button-compact" onClick={() => void load()}>
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <div className="reviews-layout">
          <aside className="reviews-summary-card">
            {totalCount > 0 && summary?.avg !== null && summary?.avg !== undefined ? (
              <>
                <div className="reviews-big-score">
                  <strong>{summary.avg.toFixed(1)}</strong>
                  <span>من 5</span>
                </div>
                <StarRow rating={summary.avg} size={20} />
                <p className="muted small">بناءً على {formatNumber(totalCount)} تقييم معتمد</p>
                <div className="reviews-breakdown">
                  {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                    const count = summary.breakdown[starKey] ?? 0;
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <div key={starKey} className="reviews-bar-row">
                        <span>{formatNumber(Number(starKey))} ★</span>
                        <div className="reviews-bar-track" aria-hidden="true">
                          <div className="reviews-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <small>{formatNumber(count)}</small>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="reviews-summary-empty">
                <strong>لا توجد تقييمات بعد</strong>
                <p className="muted small">شارك تجربتك الحقيقية مع هذا {targetType === 'product' ? 'المنتج' : 'المتجر'} لتساعد المتسوقين الآخرين.</p>
              </div>
            )}

            <div className="reviews-composer-box">
              {!currentUser ? (
                <div className="reviews-auth-prompt">
                  <p className="small muted">لتقييم هذا {targetType === 'product' ? 'المنتج' : 'المتجر'} يلزم تسجيل الدخول.</p>
                  <Link
                    className="button button-outline button-compact"
                    to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
                  >
                    تسجيل الدخول لإضافة تقييم
                  </Link>
                </div>
              ) : data?.isOwnStore ? (
                <p className="small muted">لا يمكنك تقييم متجرك أو منتجاتك الخاصة.</p>
              ) : data?.myReview && !editing ? (
                <div className="reviews-my-card">
                  <div className="reviews-my-head">
                    <strong>تقييمك المسجّل</strong>
                    {data.myReview.moderationStatus !== 'visible' && (
                      <span className="badge warn">قيد المراجعة / مخفي</span>
                    )}
                  </div>
                  <StarRow rating={data.myReview.rating} size={16} />
                  {data.myReview.title && <p className="reviews-my-title">{data.myReview.title}</p>}
                  {data.myReview.comment && <p className="small muted">{data.myReview.comment}</p>}
                  <div className="btn-row">
                    <button
                      type="button"
                      className="button button-outline button-compact"
                      onClick={() => {
                        setRating(data.myReview!.rating);
                        setTitle(data.myReview!.title);
                        setComment(data.myReview!.comment);
                        setEditing(true);
                        setFormMsg(null);
                      }}
                    >
                      تعديل التقييم
                    </button>
                    <button
                      type="button"
                      className="text-button danger-text"
                      disabled={submitting}
                      onClick={() => void deleteMyReview(data.myReview!.id)}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ) : (
                <form className="reviews-form" onSubmit={submitReview}>
                  <strong>{data?.myReview ? 'تعديل تقييمك' : 'أضف تقييمك'}</strong>
                  <StarRatingInput value={rating} onChange={setRating} disabled={submitting} />
                  <label className="field">
                    <span>عنوان مختصر (اختياري)</span>
                    <input
                      type="text"
                      maxLength={160}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="مثال: خامة ممتازة وتفاصيل متقنة"
                    />
                  </label>
                  <label className="field">
                    <span>تعليقك (اختياري)</span>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="اكتب تجربتك بكل موضوعية…"
                    />
                  </label>
                  <div className="btn-row">
                    <button type="submit" className="button button-compact" disabled={submitting}>
                      {submitting ? 'جارٍ الحفظ…' : data?.myReview ? 'حفظ التعديلات' : 'نشر التقييم'}
                    </button>
                    {editing && (
                      <button
                        type="button"
                        className="button button-outline button-compact"
                        onClick={() => setEditing(false)}
                      >
                        إلغاء
                      </button>
                    )}
                  </div>
                </form>
              )}

              {formMsg && (
                <p className={`reviews-form-msg is-${formMsg.tone}`} role="status">
                  {formMsg.text}
                </p>
              )}
            </div>
          </aside>

          <div className="reviews-list-col">
            {data && data.reviews.length === 0 ? (
              <div className="empty-state compact-empty">
                <strong>لم تُضَف أي مراجعات بعد</strong>
                <p>سيتم عرض تقييمات العملاء الحقيقية هنا فور إضافتها.</p>
              </div>
            ) : (
              <ul className="reviews-list" role="list">
                {data?.reviews.map((rev) => (
                  <li key={rev.id} className="review-card">
                    <div className="review-card-top">
                      <div className="review-author-wrap">
                        <span className="review-avatar" aria-hidden="true">
                          {rev.authorName.slice(0, 1)}
                        </span>
                        <div>
                          <strong>{rev.authorName}</strong>
                          <small className="muted">{formatArabicDate(rev.createdAt)}</small>
                        </div>
                      </div>
                      <StarRow rating={rev.rating} size={15} />
                    </div>
                    {rev.title && <h3 className="review-card-title">{rev.title}</h3>}
                    {rev.comment && <p className="review-card-body">{rev.comment}</p>}

                    <div className="review-card-actions">
                      {currentUser && !rev.isOwner && (
                        <button
                          type="button"
                          className="text-button muted small"
                          onClick={() => setReportingId((curr) => (curr === rev.id ? null : rev.id))}
                        >
                          إبلاغ عن التقييم
                        </button>
                      )}
                      {reportStatus[rev.id] && (
                        <span className="small muted" role="status">{reportStatus[rev.id]}</span>
                      )}
                    </div>

                    {reportingId === rev.id && (
                      <div className="review-report-box">
                        <label className="field">
                          <span>سبب البلاغ</span>
                          <select
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                          >
                            {REPORT_REASONS.map((r) => (
                              <option key={r.value} value={r.value}>{r.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          <span>تفاصيل إضافية (اختياري)</span>
                          <input
                            type="text"
                            maxLength={500}
                            value={reportDetails}
                            onChange={(e) => setReportDetails(e.target.value)}
                            placeholder="وضّح سبب المخالفة…"
                          />
                        </label>
                        <div className="btn-row">
                          <button
                            type="button"
                            className="button button-compact"
                            onClick={() => void submitReport(rev.id)}
                          >
                            إرسال البلاغ
                          </button>
                          <button
                            type="button"
                            className="button button-outline button-compact"
                            onClick={() => setReportingId(null)}
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
