import { describe, expect, it } from 'vitest';
import { userFacingRequestMessage } from '../../web/src/api';

describe('admin session feedback', () => {
  it('keeps invalid-login messaging distinct from an expired protected session', () => {
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'invalid email or password', true)).toBe('invalid email or password');
    expect(userFacingRequestMessage(401, 'UNAUTHORIZED', 'unauthorized', false)).toContain('انتهت جلسة الدخول');
  });

  it('gives Arabic authorization and origin-protection guidance', () => {
    expect(userFacingRequestMessage(403, 'FORBIDDEN', 'forbidden', false)).toContain('لا تملك صلاحية');
    expect(userFacingRequestMessage(403, 'ORIGIN_REQUIRED', 'origin required', false)).toContain('أعد تحميل الصفحة');
  });
});
