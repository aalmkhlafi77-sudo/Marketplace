export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export function userFacingRequestMessage(
  status: number,
  code: string,
  backendMessage: string,
  authEndpoint: boolean,
  sessionState: 'invalid' | 'valid' | 'unknown' = 'unknown',
): string {
  if (status === 0) return 'تعذر الاتصال بالخادم. لم يتم تسجيل خروجك؛ تحقق من الاتصال وحاول مرة أخرى.';
  if (status === 401 && !authEndpoint && sessionState === 'invalid') return 'انتهت جلسة الدخول فعلياً. سجّل الدخول مجدداً للمتابعة.';
  if (status === 401 && !authEndpoint && sessionState === 'valid') return 'تعذر تنفيذ الطلب، لكن جلسة الدخول ما زالت صالحة. حاول مرة أخرى.';
  if (status === 401 && !authEndpoint) return 'تعذر التحقق من الجلسة بسبب مشكلة اتصال. لم يتم تسجيل خروجك؛ حاول مرة أخرى.';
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
    public readonly sessionStatus?: string,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

let sessionVerification: Promise<boolean | null> | null = null;
export async function verifyCurrentSession(): Promise<boolean | null> {
  if (!sessionVerification) {
    sessionVerification = fetch('/api/auth/me', {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { 'X-Session-Verification': '1' },
    }).then((response) => response.status === 401 ? false : response.ok ? true : null)
      .catch(() => null)
      .finally(() => { sessionVerification = null; });
  }
  return sessionVerification;
}

/** Minimal JSON client — cookies are sent same-origin automatically. */
export async function api<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
  idempotencyKey?: string,
  onUploadProgress?: (percent: number) => void,
): Promise<T> {
  const headers: Record<string, string> = {};
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let res: Response;
  try {
    res = multipart && onUploadProgress ? await new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url); xhr.withCredentials = true;
      for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
      xhr.upload.onprogress = event => { if (event.lengthComputable) onUploadProgress(Math.round(event.loaded * 100 / event.total)); };
      xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status, headers: { 'Content-Type': 'application/json' } }));
      xhr.onerror = xhr.onabort = () => reject(new Error('Upload connection interrupted'));
      xhr.send(body as FormData);
    }) : await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      cache: method === 'GET' ? 'no-store' : 'default',
      body: body === undefined ? undefined : multipart ? body as FormData : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, 'NETWORK_ERROR', userFacingRequestMessage(0, 'NETWORK_ERROR', '', false));
  }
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
    const err = (data as { error?: ApiError } | null)?.error;
    const code = err?.code ?? 'UNKNOWN';
    let sessionState: 'invalid' | 'valid' | 'unknown' = 'unknown';
    if (res.status === 401 && !authEndpoint) {
      const valid = await verifyCurrentSession();
      sessionState = valid === false ? 'invalid' : valid === true ? 'valid' : 'unknown';
      if (valid === false) window.dispatchEvent(new CustomEvent('marketplace:session-expired'));
    }
    throw new RequestError(
      res.status,
      code,
      userFacingRequestMessage(res.status, code, err?.message ?? `request failed (${res.status})`, authEndpoint, sessionState),
      err?.details,
      res.headers.get('X-Session-Status') ?? undefined,
    );
  }
  return data as T;
}
