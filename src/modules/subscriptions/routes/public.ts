import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { subscriptionPlans } from '../../../db/schema.mysql.js';
import { getProfile } from '../../core/profile-read.js';
import { serializePlan } from '../serializers.js';
import { getRegistrationSettings } from '../settings.js';

export function registerSubscriptionPublicRoutes(app: FastifyInstance): void {
  app.get('/plans', async () => {
    const [profile, rows] = await Promise.all([
      getProfile(app.db),
      app.db
        .select()
        .from(subscriptionPlans)
        .where(
          and(
            eq(subscriptionPlans.isArchived, false),
            eq(subscriptionPlans.isActive, true),
            eq(subscriptionPlans.isPublic, true),
            eq(subscriptionPlans.allowNewSignups, true),
          ),
        )
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.priceMinor)),
    ]);

    return {
      currency: profile?.currency ?? 'SAR',
      plans: rows.map(serializePlan),
    };
  });

  app.get('/vendor-registration/config', async () => {
    const [profile, regSettings, publicPlans] = await Promise.all([
      getProfile(app.db),
      getRegistrationSettings(app.db),
      app.db
        .select()
        .from(subscriptionPlans)
        .where(
          and(
            eq(subscriptionPlans.isArchived, false),
            eq(subscriptionPlans.isActive, true),
            eq(subscriptionPlans.isPublic, true),
            eq(subscriptionPlans.allowNewSignups, true),
          ),
        )
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.priceMinor)),
    ]);

    return {
      currency: profile?.currency ?? 'SAR',
      fieldsConfig: regSettings.fieldsConfig,
      requireActiveSubscription: regSettings.requireActiveSubscription,
      allowPublicPlanSelectionOnRegister: regSettings.allowPublicPlanSelectionOnRegister,
      requireDocumentsBeforeStoreApproval: regSettings.requireDocumentsBeforeStoreApproval,
      maxDocumentSizeBytes: regSettings.maxDocumentSizeBytes,
      plans: regSettings.allowPublicPlanSelectionOnRegister ? publicPlans.map(serializePlan) : [],
    };
  });
}
