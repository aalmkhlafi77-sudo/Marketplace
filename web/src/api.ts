export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export function userFacingRequestMessage(status: number, code: string, backendMessage: string, authEndpoint: boolean): string {
  if (status === 401 && !authEndpoint) return 'انتهت جلسة الدخول. سجّل الدخول مجدداً للمتابعة.';
  if (status === 403 && code === 'ORIGIN_REQUIRED') return 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة ثم حاول مرة أخرى.';
  if (status === 403) return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
  return backendMessage;
}

export class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

/** Minimal JSON client — cookies are sent same-origin automatically. */
export async function api<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const res = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const authEndpoint = /\/api\/auth\/(?:login|register|register-vendor|me)$/.test(url);
    if (res.status === 401 && !authEndpoint) window.dispatchEvent(new CustomEvent('marketplace:session-expired'));
    const err = (data as { error?: ApiError } | null)?.error;
    const code = err?.code ?? 'UNKNOWN';
    throw new RequestError(
      res.status,
      code,
      userFacingRequestMessage(res.status, code, err?.message ?? `request failed (${res.status})`, authEndpoint),
      err?.details,
    );
  }
  return data as T;
}
