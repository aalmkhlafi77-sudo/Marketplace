import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { StarRow } from '../components/StarRating';
import { formatNumber } from '../lib/catalog';

interface AdminReviewRow {
  id: string;
  targetType: 'product' | 'store';
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  moderationStatus: 'visible' | 'hidden' | 'rejected';
  moderationNote: string | null;
  reportCount: number;
  productTitle: string | null;
  storeName: string | null;
  createdAt: string;
}

interface AdminReportRow {
  id: string;
  reviewId: string;
  reporterName: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: string;
  review: {
    id: string;
    targetType: string;
    rating: number;
    title: string;
    comment: string;
    moderationStatus: string;
  } | null;
}

const STATUS_LABELS: Record<string, string> = {
  visible: 'ظاهر',
  hidden: 'مخفي',
  rejected: 'مرفوض',
};

const REPORT_STATUS_LABELS: Record<string, string> = {
  open: 'بلاغ مفتوح',
  reviewed: 'تمت المراجعة',
  dismissed: 'تم التجاهل',
};

export default function AdminReviews() {
  const [tab, setTab] = useState<'reviews' | 'reports'>('reviews');
  const [statusFilter, setStatusFilter] = useState<'all' | 'visible' | 'hidden' | 'rejected'>('all');
  const [reportedOnly, setReportedOnly] = useState(false);
  const [reportFilter, setReportFilter] = useState<'open' | 'reviewed' | 'dismissed' | 'all'>('open');
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'reviews') {
        const res = await api<{ reviews: AdminReviewRow[] }>(
          'GET',
          `/api/admin/reviews?status=${statusFilter}&reported=${reportedOnly ? 'true' : 'all'}`,
        );
        setReviews(res.reviews);
      } else {
        const res = await api<{ reports: AdminReportRow[] }>(
          'GET',
          `/api/admin/review-reports?status=${reportFilter}`,
        );
        setReports(res.reports);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, reportedOnly, reportFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function moderateReview(id: string, moderationStatus: 'visible' | 'hidden' | 'rejected') {
    await api('PATCH', `/api/admin/reviews/${id}`, { moderationStatus });
    setFeedback(`تم تحديث حالة التقييم إلى (${STATUS_LABELS[moderationStatus]}).`);
    await loadData();
  }

  async function resolveReport(id: string, status: 'reviewed' | 'dismissed', hideReview = false) {
    await api('PATCH', `/api/admin/review-reports/${id}`, { status, hideReview });
    setFeedback(hideReview ? 'تم إخفاء التقييم وإغلاق البلاغ.' : 'تم تحديث حالة البلاغ.');
    await loadData();
  }

  return (
    <div className="admin-page">
      <div className="admin-header">
        <div>
          <h1>إدارة التقييمات والبلاغات</h1>
          <p className="muted">مراقبة تقييمات المنتجات والمتاجر، ومراجعة البلاغات الواردة من المستخدمين.</p>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className={`button ${tab === 'reviews' ? '' : 'button-outline'}`}
            onClick={() => setTab('reviews')}
          >
            التقييمات
          </button>
          <button
            type="button"
            className={`button ${tab === 'reports' ? '' : 'button-outline'}`}
            onClick={() => setTab('reports')}
          >
            بلاغات الإساءة
          </button>
        </div>
      </div>

      {feedback && (
        <div className="admin-feedback" role="status">
          <span>{feedback}</span>
          <button type="button" className="text-button" onClick={() => setFeedback(null)}>إغلاق</button>
        </div>
      )}

      {tab === 'reviews' ? (
        <>
          <div className="admin-toolbar">
            <label className="field-inline">
              <span>الحالة:</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                <option value="all">الكل</option>
                <option value="visible">ظاهر</option>
                <option value="hidden">مخفي</option>
                <option value="rejected">مرفوض</option>
              </select>
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={reportedOnly}
                onChange={(e) => setReportedOnly(e.target.checked)}
              />
              <span>المبلّغ عنها فقط</span>
            </label>
          </div>

          {loading ? (
            <div className="admin-loading" role="status">جارٍ تحميل التقييمات…</div>
          ) : reviews.length === 0 ? (
            <div className="empty-state compact-empty"><strong>لا توجد تقييمات مطابقة للفلتر الحالي</strong></div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>الهدف</th>
                    <th>الكاتب والتقييم</th>
                    <th>المحتوى</th>
                    <th>البلاغات</th>
                    <th>الحالة</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {reviews.map((rev) => (
                    <tr key={rev.id}>
                      <td>
                        <span className="badge">{rev.targetType === 'product' ? 'منتج' : 'متجر'}</span>
                        <div><strong>{rev.productTitle || rev.storeName || '—'}</strong></div>
                      </td>
                      <td>
                        <div><strong>{rev.authorName}</strong></div>
                        <StarRow rating={rev.rating} size={14} />
                      </td>
                      <td>
                        {rev.title && <div><strong>{rev.title}</strong></div>}
                        <p className="small muted">{rev.comment || 'بدون تعليق نصي'}</p>
                      </td>
                      <td>{formatNumber(rev.reportCount)}</td>
                      <td><span className={`badge${rev.moderationStatus === 'visible' ? ' ok' : ' warn'}`}>{STATUS_LABELS[rev.moderationStatus]}</span></td>
                      <td>
                        <div className="btn-row">
                          {rev.moderationStatus !== 'visible' && (
                            <button type="button" className="button button-outline button-compact" onClick={() => void moderateReview(rev.id, 'visible')}>إظهار</button>
                          )}
                          {rev.moderationStatus !== 'hidden' && (
                            <button type="button" className="button button-outline button-compact" onClick={() => void moderateReview(rev.id, 'hidden')}>إخفاء</button>
                          )}
                          {rev.moderationStatus !== 'rejected' && (
                            <button type="button" className="button button-outline button-compact" onClick={() => void moderateReview(rev.id, 'rejected')}>رفض</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="admin-toolbar">
            <label className="field-inline">
              <span>حالة البلاغ:</span>
              <select value={reportFilter} onChange={(e) => setReportFilter(e.target.value as typeof reportFilter)}>
                <option value="open">مفتوح</option>
                <option value="reviewed">تمت المراجعة</option>
                <option value="dismissed">تم التجاهل</option>
                <option value="all">الكل</option>
              </select>
            </label>
          </div>

          {loading ? (
            <div className="admin-loading" role="status">جارٍ تحميل البلاغات…</div>
          ) : reports.length === 0 ? (
            <div className="empty-state compact-empty"><strong>لا توجد بلاغات مطابقة</strong></div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>المبلّغ</th>
                    <th>السبب والتفاصيل</th>
                    <th>نص التقييم</th>
                    <th>الحالة</th>
                    <th>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((rep) => (
                    <tr key={rep.id}>
                      <td><strong>{rep.reporterName}</strong></td>
                      <td>
                        <div><strong>{rep.reason}</strong></div>
                        {rep.details && <p className="small muted">{rep.details}</p>}
                      </td>
                      <td>
                        {rep.review ? (
                          <>
                            <StarRow rating={rep.review.rating} size={13} />
                            <div><strong>{rep.review.title}</strong></div>
                            <p className="small muted">{rep.review.comment}</p>
                          </>
                        ) : '—'}
                      </td>
                      <td><span className="badge">{REPORT_STATUS_LABELS[rep.status]}</span></td>
                      <td>
                        {rep.status === 'open' && (
                          <div className="btn-row">
                            <button type="button" className="button button-compact" onClick={() => void resolveReport(rep.id, 'reviewed', true)}>
                              إخفاء التقييم وإغلاق
                            </button>
                            <button type="button" className="button button-outline button-compact" onClick={() => void resolveReport(rep.id, 'dismissed', false)}>
                              تجاهل
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
