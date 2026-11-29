export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  webDist: string;
  sessionTtlDays: number;
  sessionCookieSameSite: 'lax' | 'strict' | 'none';
  sessionCookieSecure: boolean;
  sessionCookiePartitioned: boolean;
  sessionDiagnostics: boolean;
}

/**
 * Loads configuration from the environment. Production refuses to boot with
 * implicit defaults (workorder §5.1: an unconfigured platform must not reach
 * real operation).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development') as AppConfig['env'];
  const databaseUrl = env.MYSQL_DATABASE_URL;
  const sessionCookieSameSite = (env.SESSION_COOKIE_SAME_SITE ?? 'lax').toLowerCase();
  if (!['lax', 'strict', 'none'].includes(sessionCookieSameSite)) {
    throw new Error('SESSION_COOKIE_SAME_SITE must be lax, strict, or none');
  }
  const sessionCookieSecure = env.SESSION_COOKIE_SECURE === undefined
    ? nodeEnv === 'production'
    : env.SESSION_COOKIE_SECURE === 'true';
  const sessionCookiePartitioned = env.SESSION_COOKIE_PARTITIONED === undefined
    ? sessionCookieSameSite === 'none'
    : env.SESSION_COOKIE_PARTITIONED === 'true';
  const sessionTtlDays = Number(env.SESSION_TTL_DAYS ?? 14);
  const sessionDiagnostics = env.SESSION_DIAGNOSTICS === 'true';
  if (env.SESSION_DIAGNOSTICS !== undefined && !['true', 'false'].includes(env.SESSION_DIAGNOSTICS)) {
    throw new Error('SESSION_DIAGNOSTICS must be true or false');
  }
  if (!Number.isSafeInteger(sessionTtlDays) || sessionTtlDays < 1 || sessionTtlDays > 90) {
    throw new Error('SESSION_TTL_DAYS must be a whole number from 1 to 90');
  }
  if (env.SESSION_COOKIE_PARTITIONED !== undefined && !['true', 'false'].includes(env.SESSION_COOKIE_PARTITIONED)) {
    throw new Error('SESSION_COOKIE_PARTITIONED must be true or false');
  }
  if (sessionCookiePartitioned && (sessionCookieSameSite !== 'none' || !sessionCookieSecure)) {
    throw new Error('Partitioned session cookies require SameSite=None and Secure');
  }
  if (env.SESSION_COOKIE_SECURE !== undefined && !['true', 'false'].includes(env.SESSION_COOKIE_SECURE)) {
    throw new Error('SESSION_COOKIE_SECURE must be true or false');
  }
  if (sessionCookieSameSite === 'none' && !sessionCookieSecure) {
    throw new Error('SameSite=None requires SESSION_COOKIE_SECURE=true');
  }
  if (nodeEnv === 'production' && !sessionCookieSecure) {
    throw new Error('production session cookies must use Secure');
  }

  if (!databaseUrl) {
    if (nodeEnv === 'production') {
      throw new Error(
        'MYSQL_DATABASE_URL must be set explicitly in production (no implicit defaults)',
      );
    }
    // Development convenience only. Production never inherits this local URL.
    return {
      env: nodeEnv,
      port: Number(env.PORT ?? 4000),
      databaseUrl:
        'mysql://marketplace:marketplace@127.0.0.1:3306/marketplace_dev',
      webDist: env.WEB_DIST ?? 'web/dist',
      sessionTtlDays,
      sessionCookieSameSite: sessionCookieSameSite as AppConfig['sessionCookieSameSite'],
      sessionCookieSecure,
      sessionCookiePartitioned,
      sessionDiagnostics,
    };
  }

  if (nodeEnv === 'production' && env.ALLOW_INSECURE_DB !== 'true') {
    const u = new URL(databaseUrl);
    if (u.password === 'marketplace' && u.hostname === '127.0.0.1') {
      throw new Error(
        'Refusing to start production against the local development database credentials',
      );
    }
  }

  return {
    env: nodeEnv,
    port: Number(env.PORT ?? 4000),
    databaseUrl,
    webDist: env.WEB_DIST ?? 'web/dist',
    sessionTtlDays,
    sessionCookieSameSite: sessionCookieSameSite as AppConfig['sessionCookieSameSite'],
    sessionCookieSecure,
    sessionCookiePartitioned,
    sessionDiagnostics,
  };
}
