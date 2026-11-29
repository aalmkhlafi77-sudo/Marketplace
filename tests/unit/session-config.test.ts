import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/server/config';

describe('session configuration', () => {
  it('has a bounded 14-day default and auto-partitions SameSite=None cookies', () => {
    const config = loadConfig({ NODE_ENV: 'test', SESSION_COOKIE_SAME_SITE: 'none', SESSION_COOKIE_SECURE: 'true' } as NodeJS.ProcessEnv);
    expect(config.sessionTtlDays).toBe(14);
    expect(config.sessionCookiePartitioned).toBe(true);
    expect(config.sessionCookieSecure).toBe(true);
    expect(config.sessionDiagnostics).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', SESSION_DIAGNOSTICS: 'true' } as NodeJS.ProcessEnv).sessionDiagnostics).toBe(true);
  });

  it('rejects invalid or unbounded expiries and unsafe partition settings', () => {
    for (const value of ['0', '-1', 'NaN', '91', '1.5']) {
      expect(() => loadConfig({ NODE_ENV: 'test', SESSION_TTL_DAYS: value } as NodeJS.ProcessEnv)).toThrow(/SESSION_TTL_DAYS/);
    }
    expect(() => loadConfig({ NODE_ENV: 'test', SESSION_COOKIE_SAME_SITE: 'none', SESSION_COOKIE_SECURE: 'false' } as NodeJS.ProcessEnv)).toThrow(/SameSite=None/);
    expect(() => loadConfig({ NODE_ENV: 'test', SESSION_COOKIE_PARTITIONED: 'true' } as NodeJS.ProcessEnv)).toThrow(/Partitioned/);
    expect(() => loadConfig({ NODE_ENV: 'test', SESSION_DIAGNOSTICS: 'yes' } as NodeJS.ProcessEnv)).toThrow(/SESSION_DIAGNOSTICS/);
  });
});
