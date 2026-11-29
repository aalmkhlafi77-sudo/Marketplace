export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  webDist: string;
  sessionTtlDays: number;
}

/**
 * Loads configuration from the environment. Production refuses to boot with
 * implicit defaults (workorder §5.1: an unconfigured platform must not reach
 * real operation).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development') as AppConfig['env'];
  const databaseUrl = env.DATABASE_URL;

  if (!databaseUrl) {
    if (nodeEnv === 'production') {
      throw new Error(
        'DATABASE_URL must be set explicitly in production (no implicit defaults)',
      );
    }
    // Development/test default points at the local embedded cluster (scripts/pg.mjs).
    return {
      env: nodeEnv,
      port: Number(env.PORT ?? 4000),
      databaseUrl:
        'postgres://marketplace:marketplace@127.0.0.1:54329/marketplace_dev',
      webDist: env.WEB_DIST ?? 'web/dist',
      sessionTtlDays: 14,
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
    sessionTtlDays: Number(env.SESSION_TTL_DAYS ?? 14),
  };
}
