import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';
import { canMarkMessagesRead, collectMessageDelta, otherParticipant } from '../lib/message-polling';
import { useMessageScroll } from '../lib/use-message-scroll';
import './messaging.css';

type Participant = { userId: string; role: string; displayName: string };
type Attachment = { id: string; name: string; mimeType: string; byteSize: number; downloadUrl: string };
type Thread = {
  id: string; kind: 'customer_vendor' | 'vendor_admin'; status: string;
  store: { id: string; name: string; slug: string };
  context: { productId: string | null; variantId: string | null; title: string | null; sku: string | null } | null;
  participants: Participant[]; lastMessage: { sequence: number; body: string; createdAt: string; attachments: Attachment[] } | null;
  lastSequence: number; unreadCount: number; blocked: boolean; blockedByMe: boolean; updatedAt: string;
};
type Message = { id: string; sequence: number; senderUserId: string; body: string; createdAt: string; attachments: Attachment[] };
type Notification = { id: string; threadId: string; kind: string; storeName: string; sequence: number; preview: string; createdAt: string; readAt: string | null };
type Report = { id: string; threadId: string; kind: string; store: { id: string; name: string }; reporter: string; reason: string; status: string; createdAt: string };
type Draft = { body: string; attachmentIds: string[]; idempotencyKey: string };

const prettyTime = (value: string) => new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const readableRole = (role: string) => role === 'vendor' ? 'البائع' : role === 'customer' ? 'العميل' : 'الإدارة';
const conversationPath = (id: string) => `/messages?thread=${encodeURIComponent(id)}`;
const isElementInViewport = (element: HTMLElement | null) => {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
};

export default function Messaging({ user, adminMode = false }: { user: User; adminMode?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialThread = searchParams.get('thread');
  const selectedId = initialThread;
  const [threads, setThreads] = useState<Thread[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const reportStatus = 'open' as const;
  const [reportMessages, setReportMessages] = useState<Message[]>([]);
  const [reportReason, setReportReason] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [draft, setDraft] = useState('');
  const [queued, setQueued] = useState<Draft | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pollState, setPollState] = useState<'live' | 'retrying' | 'offline'>('live');
  const [showNotifications, setShowNotifications] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [startError, setStartError] = useState<string | null>(null);
  const [startRetry, setStartRetry] = useState(0);
  const autoStartKey = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const restoreDraftFocus = useRef(false);
  const pageRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const selectedThread = useMemo(() => threads.find((thread) => thread.id === selectedId) ?? null, [threads, selectedId]);
  const selectedReport = useMemo(() => reports.find((report) => report.id === selectedReportId) ?? null, [reports, selectedReportId]);
  const [mobileListVisible, setMobileListVisible] = useState(!selectedId);
  const allMessages = selectedReportId && adminMode ? reportMessages : messages;
  const conversationKey = `${adminMode ? 'admin' : 'owner'}:${selectedReportId ?? selectedId ?? ''}:${mobileListVisible}`;
  const { streamRef: messageStreamRef, onScroll, scrollToLatest, atLatest, hasNewMessages } = useMessageScroll(conversationKey, allMessages.at(-1)?.id);

  useLayoutEffect(() => {
    if (busy || !restoreDraftFocus.current) return;
    restoreDraftFocus.current = false;
    const textarea = draftRef.current;
    if (textarea && (document.activeElement === document.body || textarea.closest('form')?.contains(document.activeElement))) textarea.focus({ preventScroll: true });
  }, [busy, messages]);

  useLayoutEffect(() => {
    const page = pageRef.current, workspace = workspaceRef.current;
    if (!page || !workspace) return;
    const frameWindow = page.ownerDocument.defaultView ?? window;
    const viewport = frameWindow.visualViewport;
    let frame = 0;
    const measure = () => {
      const viewportHeight = viewport?.height ?? frameWindow.innerHeight;
      const compact = viewportHeight < 600;
      page.classList.toggle('is-compact-viewport', compact);
      const top = workspace.getBoundingClientRect().top;
      const available = Math.max(1, Math.floor(viewportHeight + (viewport?.offsetTop ?? 0) - top - 12));
      const value = `${available}px`;
      if (page.style.getPropertyValue('--message-workspace-height') !== value) page.style.setProperty('--message-workspace-height', value);
    };
    const schedule = () => { frameWindow.cancelAnimationFrame(frame); frame = frameWindow.requestAnimationFrame(measure); };
    const observer = new frameWindow.ResizeObserver(schedule);
    observer.observe(page);
    for (const child of page.children) if (child !== workspace) observer.observe(child);
    // Header dimensions differ between the public shell, admin shell and keyboard viewport.
    const header = page.ownerDocument.querySelector('.site-header, .admin-topbar');
    if (header) observer.observe(header);
    measure();
    frameWindow.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    return () => {
      observer.disconnect(); frameWindow.cancelAnimationFrame(frame);
      frameWindow.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule); viewport?.removeEventListener('scroll', schedule);
    };
  }, [showNotifications, error, startError, pollState]);

  const refreshOwnerThreads = useCallback(async () => {
    const result = await api<{ threads: Thread[] }>('GET', `/api/messages/threads?limit=100${searchText ? `&q=${encodeURIComponent(searchText)}` : ''}`);
    setThreads(result.threads);
  }, [searchText]);

  const refreshAdminSupport = useCallback(async () => {
    const [support, reportResult] = await Promise.all([
      api<{ threads: Thread[] }>('GET', `/api/admin/support?limit=100${searchText ? `&q=${encodeURIComponent(searchText)}` : ''}`),
      api<{ reports: Report[] }>('GET', `/api/admin/reports?status=${reportStatus}&limit=100`),
    ]);
    setThreads(support.threads);
    setReports(reportResult.reports);
  }, [reportStatus, searchText]);

  const refreshNotifications = useCallback(async () => {
    const [inbox, count] = await Promise.all([
      api<{ notifications: Notification[] }>('GET', '/api/messages/notifications'),
      api<{ count: number }>('GET', '/api/messages/unread-count'),
    ]);
    setNotifications(inbox.notifications);
    setUnreadCount(count.count);
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 2500;
    let inFlight = false;
    const run = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        if (adminMode) await refreshAdminSupport();
        else await refreshOwnerThreads();
        if (!adminMode || user.role === 'admin') await refreshNotifications();
        delay = document.hidden ? 18000 : 5000;
        setPollState('live');
      } catch {
        delay = Math.min(Math.max(delay * 2, 5000), 60000);
        setPollState(delay >= 30000 ? 'offline' : 'retrying');
      } finally {
        inFlight = false;
        if (active) timer = setTimeout(run, delay);
      }
    };
    void run();
    const onVisibility = () => { if (!document.hidden) { clearTimeout(timer); void run(); } };
    const onOnline = () => { clearTimeout(timer); void run(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('online', onOnline); };
  }, [adminMode, refreshAdminSupport, refreshNotifications, refreshOwnerThreads, user.role]);

  useEffect(() => {
    if (adminMode || user.role !== 'customer') return;
    const storeId = searchParams.get('storeId');
    if (!storeId) return;
    const marker = [storeId, searchParams.get('productId'), searchParams.get('variantId')].join(':');
    if (autoStartKey.current === marker) return;
    autoStartKey.current = marker;
    let active = true;
    const body = { kind: 'customer_vendor', storeId, ...(searchParams.get('productId') ? { productId: searchParams.get('productId') } : {}), ...(searchParams.get('variantId') ? { variantId: searchParams.get('variantId') } : {}) };
    api<{ thread: Thread }>('POST', '/api/messages/threads', body)
      .then(({ thread }) => { if (active) { setStartError(null); setSearchParams({ thread: thread.id }, { replace: true }); } })
      .catch((cause: unknown) => { if (active) { autoStartKey.current = null; setStartError(cause instanceof Error ? cause.message : 'تعذر بدء المحادثة.'); } });
    return () => { active = false; };
  }, [adminMode, searchParams, setSearchParams, startRetry, user.role]);

  useEffect(() => {
    setMobileListVisible(!selectedId);
    setMessages([]);
    setAttachments([]);
    setDraft('');
    setQueued(null);
    setError(null);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || adminMode && selectedReportId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let lastSequence = 0;
    let first = true;
    let inFlight = false;
    let rerunRequested = false;
    const base = adminMode ? `/api/admin/support/${selectedId}` : `/api/messages/threads/${selectedId}`;
    const run = async () => {
      if (!active) return;
      if (inFlight) { rerunRequested = true; return; }
      inFlight = true;
      try {
        const delta = await collectMessageDelta(async (cursor, limit) => {
          const query = `afterSequence=${cursor}&limit=${limit}`;
          const result = await api<{ messages: Message[]; hasMore?: boolean; lastSequence?: number }>('GET', `${base}/messages?${query}`);
          return { messages: result.messages, hasMore: result.hasMore ?? result.messages.length === limit };
        }, first ? 0 : lastSequence);
        if (!active) return;
        if (first) setMessages(delta.messages);
        else if (delta.messages.length) setMessages((current) => {
          const known = new Set(current.map((message) => message.id));
          return [...current, ...delta.messages.filter((message) => !known.has(message.id))].sort((a, b) => a.sequence - b.sequence);
        });
        lastSequence = Math.max(lastSequence, delta.lastSequence);
        first = false;
        failures = 0;
        setPollState('live');
        const mayMarkRead = canMarkMessagesRead({
          documentVisible: !document.hidden,
          documentFocused: document.hasFocus(),
          conversationSelected: Boolean(selectedId && !selectedReportId),
          conversationInViewport: isElementInViewport(messageStreamRef.current),
        });
        if (lastSequence > 0 && mayMarkRead) {
          const readUrl = adminMode ? `/api/admin/support/${selectedId}/read` : `${base}/read`;
          await api('POST', readUrl, adminMode ? undefined : { sequence: lastSequence });
        }
        if (!adminMode) void refreshNotifications().catch(() => undefined);
        timer = setTimeout(run, delta.hasMore ? 0 : document.hidden ? 14000 : 2500);
      } catch (cause) {
        if (!active) return;
        failures++;
        setPollState(failures > 4 ? 'offline' : 'retrying');
        setError(cause instanceof RequestError && cause.status === 404 ? 'المحادثة غير متاحة لهذا الحساب.' : null);
        timer = setTimeout(run, Math.min(2500 * (2 ** Math.min(failures, 5)), 60000));
      } finally {
        inFlight = false;
        if (active && rerunRequested) { rerunRequested = false; clearTimeout(timer); timer = setTimeout(run, 0); }
      }
    };
    void run();
    const onOnline = () => { clearTimeout(timer); void run(); };
    const onVisibility = () => { if (!document.hidden) { clearTimeout(timer); void run(); } };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('online', onOnline); };
  }, [adminMode, refreshNotifications, selectedId, selectedReportId]);

  useEffect(() => {
    if (!adminMode || !selectedReportId || reportMessages.length === 0) return;
    const markReportRead = () => {
      if (canMarkMessagesRead({
        documentVisible: !document.hidden,
        documentFocused: document.hasFocus(),
        conversationSelected: Boolean(selectedReportId),
        conversationInViewport: isElementInViewport(messageStreamRef.current),
      })) void api('POST', `/api/admin/reports/${selectedReportId}/read`).catch(() => undefined);
    };
    markReportRead();
    document.addEventListener('visibilitychange', markReportRead);
    window.addEventListener('focus', markReportRead);
    return () => { document.removeEventListener('visibilitychange', markReportRead); window.removeEventListener('focus', markReportRead); };
  }, [adminMode, selectedReportId, reportMessages.length]);

  useEffect(() => {
    if (!adminMode || !selectedReportId) { setReportMessages([]); return; }
    let active = true;
    api<{ messages: Message[] }>('GET', `/api/admin/reports/${selectedReportId}`)
      .then(async (result) => {
        if (!active) return;
        setReportMessages(result.messages);
      })
      .catch((cause: unknown) => active && setError(cause instanceof Error ? cause.message : 'تعذر فتح البلاغ.'));
    return () => { active = false; };
  }, [adminMode, selectedReportId]);

  function selectThread(thread: Thread) {
    setSelectedReportId(null);
    setMobileListVisible(false);
    setSearchParams({ thread: thread.id });
    setShowNotifications(false);
  }

  async function openSupportInbox() {
    setWorking(true); setError(null);
    try {
      const result = await api<{ thread: Thread }>('POST', '/api/messages/threads', { kind: 'vendor_admin' });
      await refreshOwnerThreads();
      selectThread(result.thread);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر فتح قناة دعم البائعين.'); }
    finally { setWorking(false); }
  }

  async function uploadFiles(event: ChangeEvent<HTMLInputElement>) {
    if (!selectedId || !event.currentTarget.files?.length) return;
    const files = Array.from(event.currentTarget.files).slice(0, 5 - attachments.length);
    event.currentTarget.value = '';
    setUploading(true); setError(null);
    try {
      const uploaded: Attachment[] = [];
      for (const file of files) {
        const form = new FormData(); form.append('file', file);
        let response: Response;
        try { response = await fetch(`/api/messages/threads/${selectedId}/attachments`, { method: 'POST', credentials: 'same-origin', body: form }); }
        catch { throw new Error('تعذر رفع المرفق بسبب انقطاع الاتصال. أعد المحاولة.'); }
        const payload = await response.json().catch(() => null) as { attachment?: Attachment; error?: { message?: string } } | null;
        if (!response.ok || !payload?.attachment) throw new Error(payload?.error?.message ?? `تعذر رفع المرفق (${response.status}).`);
        uploaded.push(payload.attachment);
      }
      setAttachments((current) => [...current, ...uploaded]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر رفع المرفق.'); }
    finally { setUploading(false); }
  }

  async function submitMessage(event?: FormEvent) {
    event?.preventDefault();
    if (!selectedId || (!draft.trim() && attachments.length === 0) || selectedThread?.blocked || busy) return;
    const composer = draftRef.current?.closest('form');
    const restoreFocus = Boolean(composer?.contains(document.activeElement));
    let sent = false;
    const payload = queued ?? { body: draft.trim(), attachmentIds: attachments.map((attachment) => attachment.id), idempotencyKey: `web-${crypto.randomUUID()}` };
    setQueued(payload); setBusy(true); setError(null);
    try {
      const url = adminMode ? `/api/admin/support/${selectedId}/messages` : `/api/messages/threads/${selectedId}/messages`;
      const result = await api<{ message: Message }>('POST', url, { body: payload.body, attachmentIds: payload.attachmentIds }, payload.idempotencyKey);
      scrollToLatest();
      sent = true;
      setMessages((current) => current.some((message) => message.id === result.message.id) ? current : [...current, result.message].sort((a, b) => a.sequence - b.sequence));
      setDraft(''); setAttachments([]); setQueued(null);
      if (!adminMode) { void refreshOwnerThreads(); void refreshNotifications(); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إرسال الرسالة. يمكنك إعادة المحاولة بأمان.');
    } finally {
      setBusy(false);
      restoreDraftFocus.current = sent && restoreFocus;
    }
  }

  async function reportThread(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !reportReason.trim()) return;
    setWorking(true); setError(null);
    try {
      await api('POST', `/api/messages/threads/${selectedId}/report`, { reason: reportReason.trim() });
      setReportReason(''); setError('تم إرسال البلاغ إلى فريق الإشراف المصرح.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إرسال البلاغ.'); }
    finally { setWorking(false); }
  }

  async function setBlocked(block: boolean) {
    if (!selectedId) return;
    setWorking(true); setError(null);
    try {
      await api(block ? 'POST' : 'DELETE', `/api/messages/threads/${selectedId}/block`, block ? {} : undefined);
      await refreshOwnerThreads();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحديث الحظر.'); }
    finally { setWorking(false); }
  }

  async function decideReport(status: 'reviewed' | 'dismissed') {
    if (!selectedReportId || !decisionNote.trim()) return;
    setWorking(true); setError(null);
    try {
      await api('POST', `/api/admin/reports/${selectedReportId}/decision`, { status, note: decisionNote.trim() });
      setDecisionNote(''); setSelectedReportId(null);
      const result = await api<{ reports: Report[] }>('GET', `/api/admin/reports?status=${reportStatus}&limit=100`);
      setReports(result.reports);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حفظ قرار المراجعة.'); }
    finally { setWorking(false); }
  }

  const canCompose = selectedThread?.status === 'open' && !(selectedThread.kind === 'customer_vendor' && selectedThread.blocked);

  function renderHistory(items: Message[]) {
    return <div className="message-history">
      <div ref={messageStreamRef} className="message-stream" tabIndex={0} role="region" aria-label="سجل الرسائل" aria-live="polite" aria-relevant="additions text" onScroll={onScroll}>
        <div className="message-stream-content">
          {items.map((message) => <MessageBubble key={message.id} message={message} own={message.senderUserId === user.id} />)}
          {!items.length && !selectedReportId && <div className="message-empty-stream"><span aria-hidden="true">✦</span><strong>بداية تواصل جديد</strong><p>رسائلك ومرفقاتك هنا خاصة بالمشاركين في هذه المحادثة.</p></div>}
        </div>
      </div>
      {!atLatest && items.length > 0 && <button type="button" className="message-jump-latest" onClick={scrollToLatest}>{hasNewMessages ? 'رسائل جديدة · ' : ''}أحدث الرسائل <span aria-hidden="true">↓</span></button>}
    </div>;
  }

  return (
    <section ref={pageRef} className={`messaging-page${adminMode ? ' is-admin-messaging' : ''}`} dir="rtl">
      <header className="messaging-heading">
        <div><span className="eyebrow">تواصل المنصة</span><h1>{adminMode ? 'صندوق مراسلات المنصة' : 'المراسلات'}</h1><p>{adminMode ? 'قناة دعم البائعين والبلاغات المصرح بها فقط؛ لا يوجد تصفح عام لمحادثات العملاء.' : 'محادثات آمنة بين العملاء والبائعين، مستقلة عن قنوات الاتصال الخارجية.'}</p></div>
        <div className="messaging-heading-actions">
          {!adminMode && <button type="button" className="button button-outline notification-toggle" onClick={() => setShowNotifications((value) => !value)} aria-expanded={showNotifications}>الإشعارات <span className="notification-count">{unreadCount}</span></button>}
          {user.role === 'vendor' && !adminMode && <button type="button" className="button" onClick={() => void openSupportInbox()} disabled={working}>{working ? 'جارٍ الاتصال…' : 'مراسلة الإدارة'}</button>}
        </div>
      </header>
      {pollState !== 'live' && <div className={`message-connection-state is-${pollState}`} role="status">{pollState === 'offline' ? 'الاتصال متوقف مؤقتاً — ستتم إعادة المحاولة تلقائياً.' : 'جارٍ استعادة الاتصال…'}</div>}
      {startError && <div className="message-notice is-error" role="alert">{startError}<button type="button" className="button button-quiet" onClick={() => setStartRetry((count) => count + 1)}>إعادة محاولة بدء المحادثة</button></div>}
      {error && <div className={`message-notice${error.startsWith('تم إرسال') ? ' is-success' : ' is-error'}`} role="status">{error}<button type="button" aria-label="إغلاق التنبيه" onClick={() => setError(null)}>×</button></div>}
      {showNotifications && <aside className="message-notification-panel" aria-label="الإشعارات الداخلية"><div className="message-subheading"><h2>آخر الإشعارات</h2><button type="button" className="text-button" onClick={() => setShowNotifications(false)}>إغلاق</button></div>{notifications.length ? notifications.map((notification) => <button type="button" className={`message-notification${notification.readAt ? '' : ' is-unread'}`} key={notification.id} onClick={() => { const thread = threads.find((item) => item.id === notification.threadId); if (thread) selectThread(thread); else setSearchParams({ thread: notification.threadId }); }}><strong>{notification.storeName}</strong><span>{notification.preview || 'مرفق جديد'}</span><time>{prettyTime(notification.createdAt)}</time></button>) : <p className="muted">لا توجد إشعارات حالياً.</p>}</aside>}

      <div ref={workspaceRef} className={`message-workspace${mobileListVisible ? ' is-mobile-list-visible' : ' is-mobile-conversation-visible'}`}>
        <aside className="message-sidebar" aria-label={adminMode ? 'قائمة محادثات الدعم والبلاغات' : 'قائمة المحادثات'}>
          <label className="message-search"><span className="sr-only">بحث في المحادثات</span><input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="ابحث في المحادثات" /></label>
          {adminMode && <div className="report-queue"><div className="message-subheading"><h2>البلاغات المفتوحة</h2><span className="message-count">إشراف محدود</span></div>{reports.map((report) => <button type="button" key={report.id} className={`report-queue-item${selectedReportId === report.id ? ' is-selected' : ''}`} onClick={() => { setSelectedReportId(report.id); setMobileListVisible(false); setSearchParams({}); setError(null); }}><strong>{report.store.name}</strong><span>{report.reason}</span><small>{report.reporter} · {prettyTime(report.createdAt)}</small></button>)}{!reports.length && <p className="muted">لا توجد بلاغات في هذا التصنيف.</p>}</div>}
          <div className="message-subheading"><h2>{adminMode ? 'دعم البائعين' : 'صندوق الوارد'}</h2><span className="message-count">{threads.length}</span></div>
          <div className="thread-list" role="list">
            {threads.map((thread) => {
              const other = otherParticipant(thread.participants, user.id, user.role);
              const title = thread.kind === 'vendor_admin' ? `دعم الإدارة · ${thread.store.name}` : (other?.displayName || thread.store.name);
              return <button type="button" role="listitem" key={thread.id} className={`thread-list-item${selectedId === thread.id && !selectedReportId ? ' is-selected' : ''}`} onClick={() => selectThread(thread)}><span className="thread-avatar" aria-hidden="true">{title.slice(0, 1)}</span><span className="thread-list-copy"><strong>{title}</strong><span>{thread.context?.title ? `عن: ${thread.context.title}` : thread.lastMessage?.body || 'ابدأ المحادثة بأمان'}</span><small>{thread.kind === 'vendor_admin' ? 'دعم البائعين' : 'محادثة المتجر'}{thread.lastMessage ? ` · ${prettyTime(thread.lastMessage.createdAt)}` : ''}</small></span>{thread.unreadCount > 0 && <span className="thread-unread" aria-label={`${thread.unreadCount} غير مقروء`}>{thread.unreadCount}</span>}</button>;
            })}
            {!threads.length && <div className="message-empty-sidebar"><span aria-hidden="true">✉</span><strong>لا توجد محادثات بعد</strong><p>{user.role === 'customer' ? 'يمكنك مراسلة البائع مباشرة من صفحة المنتج أو المتجر.' : 'ستظهر محادثات المتجر هنا عند استلامها.'}</p>{user.role === 'customer' && <Link className="button button-outline" to="/products">استكشاف المنتجات</Link>}</div>}
          </div>
        </aside>

        <section className="message-conversation" aria-label="محتوى المحادثة">
          {selectedReport && adminMode ? (
            <>
              <header className="conversation-header"><button type="button" className="mobile-thread-back" onClick={() => setMobileListVisible(true)} aria-label="العودة إلى قائمة المحادثات">رجوع للقائمة</button><div><span className="eyebrow">بلاغ إشرافي · لا يفتح بقية المحادثات الخاصة</span><h2>{selectedReport.store.name}</h2><p>من {selectedReport.reporter} · {prettyTime(selectedReport.createdAt)}</p></div><span className="badge warn">{selectedReport.status === 'open' ? 'مفتوح' : selectedReport.status === 'reviewed' ? 'تمت المراجعة' : 'مغلق'}</span></header>
              <div className="report-reason"><strong>سبب البلاغ</strong><p>{selectedReport.reason}</p></div>
              {renderHistory(reportMessages)}
              {selectedReport.status === 'open' && <form className="report-decision" onSubmit={(event) => { event.preventDefault(); void decideReport('reviewed'); }}><label>ملاحظة المراجعة<textarea value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} required maxLength={2000} /></label><div><button className="button" type="submit" disabled={working || !decisionNote.trim()}>تسجيل المراجعة</button><button className="button button-outline" type="button" disabled={working || !decisionNote.trim()} onClick={() => void decideReport('dismissed')}>إغلاق البلاغ</button></div></form>}
            </>
          ) : selectedThread ? (
            <>
              <header className="conversation-header"><button type="button" className="mobile-thread-back" onClick={() => setMobileListVisible(true)} aria-label="العودة إلى قائمة المحادثات">رجوع للمحادثات</button><span className="thread-avatar is-large" aria-hidden="true">{(otherParticipant(selectedThread.participants, user.id, user.role)?.displayName || selectedThread.store.name).slice(0, 1)}</span><div className="conversation-title"><span className="eyebrow">{selectedThread.kind === 'vendor_admin' ? 'قناة دعم خاصة' : readableRole(otherParticipant(selectedThread.participants, user.id, user.role)?.role ?? 'vendor')}</span><h2>{selectedThread.kind === 'vendor_admin' ? `الدعم · ${selectedThread.store.name}` : otherParticipant(selectedThread.participants, user.id, user.role)?.displayName || selectedThread.store.name}</h2><p>{selectedThread.context?.title ? <>سياق المنتج: <strong>{selectedThread.context.title}</strong>{selectedThread.context.sku ? ` · ${selectedThread.context.sku}` : ''}</> : selectedThread.store.name}</p></div><div className="conversation-actions">{selectedThread.context?.productId && <Link className="button button-quiet" to={`/products?store=${encodeURIComponent(selectedThread.store.slug)}`}>عرض المتجر</Link>}</div></header>
              {renderHistory(allMessages)}
              <div className="message-policy-note"><span aria-hidden="true">◈</span> لا تُنشأ طلبات أو مدفوعات عند المراسلة. الملفات الخاصة لا تحفظ في معرض الصور العام.</div>
              {selectedThread.kind === 'customer_vendor' && <div className="conversation-safety"><details><summary>خيارات الأمان</summary><div className="safety-controls"><form onSubmit={(event) => void reportThread(event)}><label htmlFor="report-reason">إبلاغ عن المحادثة</label><div><input id="report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)} placeholder="اذكر سبب البلاغ" maxLength={2000} required /><button className="button button-outline" type="submit" disabled={working || !reportReason.trim()}>إرسال البلاغ</button></div></form>{selectedThread.blocked && !selectedThread.blockedByMe ? <span className="muted">الطرف الآخر أوقف المراسلة؛ لا يمكن إلغاء حظره من حسابك.</span> : <button className="button button-danger-outline" type="button" disabled={working} onClick={() => void setBlocked(!selectedThread.blockedByMe)}>{selectedThread.blockedByMe ? 'إلغاء الحظر' : 'حظر الطرف الآخر'}</button>}{selectedThread.blocked && <span className="muted">المراسلة متوقفة حتى يُرفع الحظر.</span>}</div></details></div>}
              {canCompose ? <form className="message-composer" onSubmit={(event) => void submitMessage(event)}><div className="attachment-preview-row">{attachments.map((attachment) => <span className="attachment-chip" key={attachment.id}><a href={attachment.downloadUrl} target="_blank" rel="noreferrer">{attachment.name}</a><button type="button" aria-label={`إزالة ${attachment.name}`} onClick={() => setAttachments((current) => current.filter((file) => file.id !== attachment.id))}>×</button><small>{Math.ceil(attachment.byteSize / 1024)} ك.ب</small></span>)}</div><label className="sr-only" htmlFor="message-draft">اكتب رسالة</label><textarea ref={draftRef} id="message-draft" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="اكتب رسالتك…" maxLength={10000} rows={2} disabled={busy} /><div className="composer-controls"><div><button type="button" className="button button-quiet" onClick={() => fileRef.current?.click()} disabled={uploading || attachments.length >= 5}>إرفاق ملف</button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={(event) => void uploadFiles(event)} /><small>صور أو PDF · حتى 5 م.ب · بحد أقصى 5 ملفات</small></div><button className="button" type="submit" disabled={busy || uploading || (!draft.trim() && attachments.length === 0)}>{busy ? 'جارٍ الإرسال…' : queued ? 'إعادة محاولة الإرسال' : 'إرسال الرسالة'}</button></div></form> : <div className="message-closed-notice" role="status">{selectedThread.blocked ? 'المراسلة متوقفة بسبب الحظر. ارفع الحظر للمتابعة.' : 'هذه المحادثة مغلقة ولا تستقبل رسائل جديدة.'}</div>}
            </>
          ) : <div className="message-welcome"><span className="message-welcome-mark" aria-hidden="true">✉</span><h2>{adminMode ? 'اختر محادثة دعم أو بلاغاً مصرحاً' : 'مساحتك الآمنة للمراسلة'}</h2><p>{adminMode ? 'تصل الإدارة إلى دعم البائعين والبلاغات المفتوحة عبر مسارات إشراف مدققة فقط.' : 'اختر محادثة من صندوق الوارد، أو ابدأ من صفحة منتج أو متجر.'}</p>{!adminMode && <Link className="button button-outline" to="/products">استكشف السوق</Link>}</div>}
        </section>
      </div>
    </section>
  );
}

function MessageBubble({ message, own }: { message: Message; own: boolean }) {
  return <article className={`message-bubble${own ? ' is-own' : ''}`} data-sequence={message.sequence}><div className="message-bubble-meta"><strong>{own ? 'أنت' : 'مشارك'}</strong><time>{prettyTime(message.createdAt)}</time></div>{message.body && <p>{message.body}</p>}{message.attachments.length > 0 && <div className="message-attachments">{message.attachments.map((file) => <a className="message-file-link" href={file.downloadUrl} key={file.id} target="_blank" rel="noreferrer"><span aria-hidden="true">{file.mimeType === 'application/pdf' ? '▤' : '▧'}</span><span><strong>{file.name}</strong><small>{file.mimeType} · {Math.ceil(file.byteSize / 1024)} ك.ب</small></span></a>)}</div>}</article>;
}
