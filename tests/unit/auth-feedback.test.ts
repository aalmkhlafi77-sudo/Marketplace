import { afterEach, describe, expect, it, vi } from 'vitest';
import { userFacingRequestMessage, verifyCurrentSession } from '../../web/src/api';

afterEach(() => { vi.unstubAllGlobals(); });

describe('admin session feedback', () => {
  it('keeps invalid-login messaging distinct from expired and still-valid sessions', () => {
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'invalid email or password', true)).toBe('invalid email or password');
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'unauthorized', false, 'invalid')).toContain('انتهت جلسة الدخول');
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'unauthorized', false, 'valid')).toContain('ما زالت صالحة');
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'unauthorized', false, 'unknown')).toContain('لم يتم تسجيل خروجك');
  });

  it('does not treat connection failures as session invalidation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 503, ok: false }));
    await expect(verifyCurrentSession()).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(verifyCurrentSession()).resolves.toBeNull();
    expect(userFacingRequestMessage(0, 'NETWORK_ERROR', '', false)).toContain('لم يتم تسجيل خروجك');
  });

  it('confirms only actual /me responses as active or invalid sessions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200, ok: true }));
    await expect(verifyCurrentSession()).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401, ok: false }));
    await expect(verifyCurrentSession()).resolves.toBe(false);
  });

  it('gives Arabic authorization and Origin-protection guidance', () => {
    expect(userFacingRequestMessage(403, 'FORBIDDEN', 'forbidden', false)).toContain('لا تملك صلاحية');
    expect(userFacingRequestMessage(403, 'ORIGIN_REQUIRED', 'origin required', false)).toContain('أعد تحميل الصفحة');
  });
});
