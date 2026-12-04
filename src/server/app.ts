import { registerVendorProductActions } from '../modules/catalog/routes/vendor-product-actions.js';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { sql } from 'drizzle-orm';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { withNamedLock, type Db, type Pool } from './db.js';
import { registerAuthRoutes } from '../modules/core/routes/auth.js';
import { registerProfileRoutes } from '../modules/core/routes/profile.js';
import { registerSetupRoutes } from '../modules/core/routes/setup.js';
import { registerPlatformContentRoutes } from '../modules/core/routes/platform-content.js';
import { registerVendorRoutes } from '../modules/vendors/routes/vendor.js';
import { registerVendorMediaRoutes } from '../modules/vendors/routes/vendor-media.js';
import { registerInquiryRoutes } from '../modules/vendors/routes/inquiries.js';
import { registerAdminCityRoutes } from '../modules/vendors/routes/admin-cities.js';
import { registerAdminStoreRoutes } from '../modules/vendors/routes/admin-stores.js';
import { registerAdminVendorRoutes } from '../modules/vendors/routes/admin-vendors.js';
import { registerPublicStoreRoutes } from '../modules/vendors/routes/public-stores.js';
import { registerVendorProductRoutes } from '../modules/catalog/routes/vendor-products.js';
import { registerAdminCatalogRoutes } from '../modules/catalog/routes/admin-catalog.js';
import { registerAdminMetadataRoutes } from '../modules/catalog/routes/admin-metadata.js';
import { registerAdminProductRoutes } from '../modules/catalog/routes/admin-products.js';
import { registerAdminProductReviewRoutes } from '../modules/catalog/routes/admin-product-reviews.js';
import { registerPublicCatalogRoutes } from '../modules/catalog/routes/public-catalog.js';
import { registerBrowseRoutes } from '../modules/catalog/routes/browse.js';
import { registerLedgerRoutes } from '../modules/finance/routes/admin-ledger.js';
import { registerCheckoutRoutes } from '../modules/commerce/routes/checkout.js';
import { registerCustomizationRoutes } from '../modules/customization/routes.js';
import { registerMessagingRoutes } from '../modules/messaging/routes.js';
import { registerSubscriptionPublicRoutes } from '../modules/subscriptions/routes/public.js';
import { registerVendorSubscriptionRoutes } from '../modules/subscriptions/routes/vendor.js';
import { registerAdminSubscriptionRoutes } from '../modules/subscriptions/routes/admin.js';
import { registerReviewRoutes } from '../modules/catalog/routes/reviews.js';
import { registerWishlistRoutes } from '../modules/catalog/routes/wishlist.js';
import { registerVisibilityRoutes } from '../modules/vendors/routes/visibility.js';
import { AppError } from '../shared/errors.js';
import type { AppConfig } from './config.js';
import { resolveSession, SESSION_COOKIE } from './auth.js';
import { getUploadRoot } from './uploads.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig;
    db: Db;
    pool: Pool;
    acquireNamedLock?: <T>(name: string, timeoutSeconds: number, run: () => Promise<T>) => Promise<T>;
  }
}

export interface AppDeps {
  config: AppConfig;
  db: Db;
  pool: Pool;
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const sessionDiagnosticStartedAt = new WeakMap<FastifyRequest, number>();

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, db, pool } = deps;
  const app = Fastify({
    logger: config.env !== 'test',
  });

  app.decorate('config', config);
  app.decorate('db', db);
  app.decorate('pool', pool);
  app.decorate('acquireNamedLock', async <T>(name: string, timeoutSeconds: number, run: () => Promise<T>) => {
    return withNamedLock(pool, name, timeoutSeconds, run);
  });
  app.get('/health', async () => {
    await db.execute(sql`SELECT 1`);
    return { status: 'ok', database: 'ok' };
  });

  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });

  // Allowed browser origins for state-changing requests (dev UI runs on its
  // own port behind a proxy; production is same-origin). Non-browser clients
  // without Origin rely on SameSite=Lax cookies + server-side authorization.
  const allowedOrigins = new Set(
    (
      process.env.ALLOWED_ORIGINS ??
      (config.env === 'development'
        ? 'http://localhost:5173,http://127.0.0.1:5173'
        : '')
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  app.addHook('onRequest', async (req) => {
    if (config.sessionDiagnostics) sessionDiagnosticStartedAt.set(req, Date.now());
    if (MUTATING.has(req.method)) {
      const origin = req.headers.origin;
      // Cross-site iframe sessions require SameSite=None; in that mode every
      // cookie-authenticated write must carry a verifiable browser Origin.
      // This preserves CSRF protection instead of relying on SameSite=Lax.
      if (config.sessionCookieSameSite === 'none' && req.cookies[SESSION_COOKIE] && !origin) {
        throw new AppError(403, 'ORIGIN_REQUIRED', 'origin header required for session-authenticated writes');
      }
      if (origin) {
        let host: string;
        try {
          host = new URL(origin).host;
        } catch {
          throw new AppError(403, 'INVALID_ORIGIN', 'invalid origin header');
        }
        if (host !== req.headers.host && !allowedOrigins.has(origin)) {
          throw new AppError(403, 'INVALID_ORIGIN', 'origin not allowed');
        }
      }
    }
    req.sessionResolution = await resolveSession(db, req, config.sessionTtlDays);
  });

  app.addHook('onResponse', async (req, reply) => {
    if (!config.sessionDiagnostics) return;
    const pathOnly = req.url.split('?')[0] ?? req.url;
    if (pathOnly !== '/api/auth/login' && pathOnly !== '/api/auth/logout' && pathOnly !== '/api/auth/me' && !pathOnly.startsWith('/api/admin/')) return;
    const origin = req.headers.origin;
    let originMatchesHost: boolean | null = null;
    if (origin) {
      try { originMatchesHost = new URL(origin).host === req.headers.host; }
      catch { originMatchesHost = false; }
    }
    const forwardedProtoHeader = req.headers['x-forwarded-proto'];
    const forwardedProto = typeof forwardedProtoHeader === 'string' && /^(https?|wss?)$/i.test(forwardedProtoHeader)
      ? forwardedProtoHeader.toLowerCase()
      : 'absent_or_unrecognized';
    const startedAt = sessionDiagnosticStartedAt.get(req);
    req.log.info({
      event: 'auth.session_diagnostic',
      method: req.method,
      route: req.routeOptions.url ?? pathOnly,
      result: req.sessionResolution ?? 'unresolved',
      status: reply.statusCode,
      cookiePresent: Boolean(req.cookies[SESSION_COOKIE]),
      sessionCookieIssued: Boolean(reply.getHeader('set-cookie')),
      originPresent: Boolean(origin),
      originMatchesHost,
      forwardedProto,
      elapsedMs: startedAt === undefined ? null : Math.max(0, Date.now() - startedAt),
    }, 'safe session diagnostic');
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      // Safe, token-free diagnostic for DevTools when auth fails. Deliberately
      // reports only a reason category; never expose token hashes or identities.
      if (err.status === 401 && (req.url === '/api/auth/me' || req.url.startsWith('/api/admin/'))) {
        reply.header('X-Session-Status', req.sessionResolution ?? 'unavailable');
      }
      reply.code(err.status).send({
        error: { code: err.code, message: err.message, details: err.details },
      });
      return;
    }
    const fastifyErr = err as {
      statusCode?: number;
      code?: string;
      message?: string;
    };
    const status = fastifyErr.statusCode ?? 500;
    if (status < 500) {
      reply.code(status).send({
        error: {
          code: fastifyErr.code ?? 'BAD_REQUEST',
          message: fastifyErr.message,
        },
      });
      return;
    }
    const route = req.routeOptions.url ?? '';
    if (/subscription|vendor-documents|vendor\/documents|vendors\/documents|commercial-profile|register-vendor/.test(route)) {
      req.log.error({ route, errorCode: fastifyErr.code ?? 'INTERNAL' }, 'sensitive route failed');
    } else {
      req.log.error(err);
    }
    reply.code(500).send({
      error: { code: 'INTERNAL', message: 'internal server error' },
    });
  });

  await app.register(
    async (api) => {
      registerSetupRoutes(api);
      registerAuthRoutes(api);
      registerProfileRoutes(api);
      registerVendorRoutes(api);
      registerVendorMediaRoutes(api);
      registerInquiryRoutes(api);
      registerAdminStoreRoutes(api);
      registerAdminCityRoutes(api);
      registerAdminVendorRoutes(api);
      registerPublicStoreRoutes(api);
      registerVendorProductRoutes(api);
      registerVendorProductActions(api);
      registerAdminCatalogRoutes(api);
      registerAdminMetadataRoutes(api);
      registerAdminProductRoutes(api);
      registerAdminProductReviewRoutes(api);
      registerPublicCatalogRoutes(api);
      registerBrowseRoutes(api);
      registerLedgerRoutes(api);
      registerCheckoutRoutes(api);
      registerCustomizationRoutes(api);
      registerMessagingRoutes(api);
      registerSubscriptionPublicRoutes(api);
      registerVendorSubscriptionRoutes(api);
      registerAdminSubscriptionRoutes(api);
      registerReviewRoutes(api);
      registerWishlistRoutes(api);
      registerPlatformContentRoutes(api);
      registerVisibilityRoutes(api);
    },
    { prefix: '/api' },
  );

  // Uploaded media (validated files, random names, served read-only).
  // `wildcard: true` (default) serves files added AFTER startup — with
  // `wildcard: false` @fastify/static only routes files globbed at
  // registration time, so fresh uploads404'd (CI failure run 46183053087).
  const uploadsDir = getUploadRoot();
  fs.mkdirSync(uploadsDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
    decorateReply: false,
    wildcard: true,
  });

  // Serve the built SPA when present (dev UI runs through Vite instead).
  const webDist = path.resolve(config.webDist);
  const indexPath = path.join(webDist, 'index.html');
  const indexHtml = fs.existsSync(indexPath)
    ? fs.readFileSync(indexPath, 'utf8')
    : null;
  if (indexHtml !== null) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: true,
    });
  }

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      reply.code(404).send({
        error: { code: 'NOT_FOUND', message: 'route not found' },
      });
      return;
    }
    const pathname = (req.url.split('?')[0] ?? req.url);
    // Paths that look like files (assets, uploads) must 404 honestly —
    // never fall back to the SPA shell (that masked a missing image as 200).
    const looksLikeFile = path.extname(pathname) !== '';
    if (indexHtml !== null && req.method === 'GET' && !looksLikeFile) {
      reply.code(200).type('text/html; charset=utf-8').send(indexHtml);
      return;
    }
    reply.code(404).send({
      error: { code: 'NOT_FOUND', message: 'not found' },
    });
  });

  return app;
}
