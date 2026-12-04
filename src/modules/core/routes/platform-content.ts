import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { faqItems, platformPolicies } from '../../../db/schema.mysql.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';

const POLICY_TYPES = ['privacy', 'terms', 'vendor_terms', 'disclaimer', 'policy'] as const;
const FAQ_AUDIENCES = ['buyer', 'seller', 'all'] as const;

const createPolicySchema = z.object({
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/, 'slug must contain lowercase letters, numbers, or hyphens'),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().max(500).default(''),
  content: z.string().trim().min(10).max(25000),
  policyType: z.enum(POLICY_TYPES).default('policy'),
  isPublished: z.boolean().default(false),
  isDraft: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

const updatePolicySchema = createPolicySchema.partial();

const createFaqSchema = z.object({
  audience: z.enum(FAQ_AUDIENCES).default('buyer'),
  category: z.string().trim().min(1).max(80).default('عام'),
  question: z.string().trim().min(3).max(300),
  answer: z.string().trim().min(3).max(5000),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isPublished: z.boolean().default(true),
});

const updateFaqSchema = createFaqSchema.partial();

const INITIAL_POLICY_DRAFTS: Array<{
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  policyType: (typeof POLICY_TYPES)[number];
  sortOrder: number;
}> = [
  {
    id: '80000000-0000-4000-8000-000000000001',
    slug: 'privacy-policy',
    title: 'سياسة الخصوصية [مسودة للمراجعة]',
    summary: 'توضيح أولي لكيفية التعامل مع بيانات الحسابات والرسائل وتفضيلات الظهور على المنصة.',
    policyType: 'privacy',
    sortOrder: 1,
    content: `[مسودة للمراجعة القانونية قبل الاعتماد النهائي]

1. البيانات التي يتم جمعها
تجمع المنصة البيانات الأساسية اللازمة لتشغيل الحسابات مثل الاسم المعروض، البريد الإلكتروني، وتفضيلات المستخدم (مثل قائمة المفضلة والتقييمات والمحادثات الداخلية). كما يقدّم التجار بيانات متاجرهم العامة والبيانات التجارية المطلوبة للتوثيق.

2. حماية البيانات التجارية والحساسة
تُحفظ البيانات التجارية ومستندات التحقق الخاصة بالتجار في مسارات إدارية مقيدة، ولا تُعرض للزوار في الصفحات العامة أو عبر واجهات القراءة العامة.

3. إعدادات ظهور بيانات البائع
يستطيع مدير المنصة ضبط سياسة ظهور حقول المتجر العامة، ويمكن للبائع التحكم في الحقول المصرح له بإظهارها أو إخفائها لرواد السوق.

4. التعديل والحذف
يمكن للمستخدمين تعديل بيانات حساباتهم أو تقييماتهم، ويمكن للإدارة تحديث هذه المسودة ونشر النسخة المعتمدة من لوحة التحكم.`,
  },
  {
    id: '80000000-0000-4000-8000-000000000002',
    slug: 'terms-of-use',
    title: 'شروط الاستخدام [مسودة للمراجعة]',
    summary: 'الضوابط العامة لتصفح السوق وإضافة التقييمات والمراسلات بين المستخدمين والمتاجر.',
    policyType: 'terms',
    sortOrder: 2,
    content: `[مسودة للمراجعة القانونية قبل الاعتماد النهائي]

1. طبيعة المنصة
تعمل المنصة كسوق متعدد المتاجر يتيح عرض منتجات المتاجر المعتمدة وتسهيل التواصل المباشر مع أصحابها عبر قنوات الاتصال المعلنة أو نظام المراسلات الداخلي.

2. ضوابط التقييمات والمحتوى
يلتزم المستخدم عند إضافة أي تقييم أو مراجعة بالموضوعية والصدق. يُمنع نشر المحتوى المسيء أو الإعلانات العشوائية أو محاولة تقييم المتجر لنفسه، وتخضع البلاغات لمراجعة الإدارة.

3. توفر المنتجات والأسعار
تظهر أسعار المنتجات وحالة توفرها حسب آخر تحديث من المتجر. قد تتطلب بعض المنتجات الاستفسار المباشر عن السعر أو المواصفات قبل الاتفاق.`,
  },
  {
    id: '80000000-0000-4000-8000-000000000003',
    slug: 'vendor-agreement',
    title: 'اتفاقية البائعين والمتاجر [مسودة للمراجعة]',
    summary: 'الالتزامات التشغيلية لفتح المتجر وإدارة الباقات والمنتجات والتواصل مع العملاء.',
    policyType: 'vendor_terms',
    sortOrder: 3,
    content: `[مسودة للمراجعة القانونية قبل الاعتماد النهائي]

1. اعتماد المتجر والاشتراك
يخضع انضمام المتجر لمراجعة إدارة المنصة والالتزام بنظام الباقات والاشتراكات المعتمد وحدود المنتجات المسموح بها في كل باقة.

2. دقة بيانات المنتجات
يتعهد البائع بدقة الأوصاف والصور والألوان والمقاسات والأسعار المعلنة في صفحة كل منتج.

3. خصوصية التواصل وإخلاء المسؤولية
يتولى البائع مسؤولية التواصل المباشر مع العملاء عبر القنوات التي يختار إظهارها والرد على استفساراتهم عبر نظام المراسلات.`,
  },
  {
    id: '80000000-0000-4000-8000-000000000004',
    slug: 'direct-contact-disclaimer',
    title: 'إخلاء المسؤولية والتواصل المباشر [مسودة للمراجعة]',
    summary: 'توضيح حدود دور المنصة في التصفح والتواصل المباشر مع المتاجر المستقلة.',
    policyType: 'disclaimer',
    sortOrder: 4,
    content: `[مسودة للمراجعة القانونية قبل الاعتماد النهائي]

1. التواصل المباشر مع المتجر
الضغط على زر الاستفسار أو واتساب يفتح قناة تواصل مباشرة مع المتجر المعني لتنسيق التفاصيل والاتفاق مباشرة، ولا يخصم من مخزون المنصة أو ينشئ فاتورة إلكترونية داخل المنصة.

2. مسؤولية المعاملات
تتم التفاهمات المتعلقة بالدفع والتسليم والضمان أو الاستبدال وفق الاتفاق المباشر مع كل متجر، بينما توفر المنصة أدوات العرض والبحث والتقييم والمراسلات الداخلية.`,
  },
];

const INITIAL_FAQS: Array<{
  id: string;
  audience: 'buyer' | 'seller' | 'all';
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
}> = [
  {
    id: '81000000-0000-4000-8000-000000000001',
    audience: 'buyer',
    category: 'التصفح والشراء',
    question: 'كيف أتواصل مع المتجر للاستفسار أو طلب المنتج؟',
    answer: 'من صفحة أي منتج أو متجر يمكنك استخدام زر الاستفسار المباشر عبر واتساب أو قنوات الاتصال الظاهرة، أو استخدام زر "مراسلة البائع" للتواصل عبر نظام المراسلات الداخلي داخل المنصة.',
    sortOrder: 1,
  },
  {
    id: '81000000-0000-4000-8000-000000000002',
    audience: 'buyer',
    category: 'التصفح والشراء',
    question: 'كيف أستخدم الفلاتر المتقدمة للوصول للمنتج المناسب؟',
    answer: 'يمكنك التصفية حسب المدينة، المتجر، التصنيف، العلامة التجارية، حالة التوفر، نطاق السعر، والسمات مثل اللون والمقاس والخامة سواء على سطح المكتب أو من درج الفلاتر السريع في الجوال.',
    sortOrder: 2,
  },
  {
    id: '81000000-0000-4000-8000-000000000003',
    audience: 'buyer',
    category: 'المفضلة والحساب',
    question: 'هل تُحفظ قائمة المفضلة إذا لم أكن مسجلاً للدخول؟',
    answer: 'نعم، تُحفظ المنتجات المفضلة مؤقتاً في متصفحك أثناء التصفح كزائر، وعند تسجيل الدخول يمكنك مزامنتها وحفظها في حسابك للوصول إليها من أي جهاز.',
    sortOrder: 3,
  },
  {
    id: '81000000-0000-4000-8000-000000000004',
    audience: 'buyer',
    category: 'التقييمات',
    question: 'من يمكنه إضافة تقييم على المنتجات والمتاجر؟',
    answer: 'يمكن لأي مستخدم مسجل إضافة تقييم واحد (من 1 إلى 5 نجوم) مع عنوان وتعليق على كل منتج أو متجر، مع إمكانية تعديل تقييمه لاحقاً أو الإبلاغ عن التقييمات المخالفة.',
    sortOrder: 4,
  },
  {
    id: '81000000-0000-4000-8000-000000000005',
    audience: 'seller',
    category: 'التسجيل والباقات',
    question: 'كيف أفتح متجري في المنصة؟',
    answer: 'توجّه إلى صفحة "التسجيل كتاجر" وأدخل بيانات حسابك ومتجرك واختر الباقة المناسبة. بعد مراجعة الطلب والاعتماد من الإدارة يمكنك نشر منتجاتك وإدارة ملفك.',
    sortOrder: 1,
  },
  {
    id: '81000000-0000-4000-8000-000000000006',
    audience: 'seller',
    category: 'التسجيل والباقات',
    question: 'كيف أتابع حالة اشتراكي أو أطلب ترقية الباقة؟',
    answer: 'من لوحة التاجر في تبويب "الباقة والاشتراك" يمكنك الاطلاع على تفاصيل باقتك الحالية والحد الأقصى للمنتجات وتاريخ الانتهاء، وتقديم طلب ترقية أو تجديد مباشرة للإدارة.',
    sortOrder: 2,
  },
  {
    id: '81000000-0000-4000-8000-000000000007',
    audience: 'seller',
    category: 'الخصوصية والبيانات',
    question: 'كيف أتحكم في البيانات التي تظهر للزوار في صفحة متجري؟',
    answer: 'من قسم "إعدادات المتجر والخصوصية" في لوحة التاجر يمكنك تحديث المنطقة، ساعات العمل، الروابط الاجتماعية، وإظهار أو إخفاء الحقول التي تتيح سياسة المنصة التحكم بها، مع معاينة فورية لشكل متجرك أمام الزوار.',
    sortOrder: 3,
  },
  {
    id: '81000000-0000-4000-8000-000000000008',
    audience: 'seller',
    category: 'المنتجات والكتالوج',
    question: 'هل يمكنني إضافة منتجات متعددة الألوان والمقاسات؟',
    answer: 'نعم، يدعم محرر المنتجات إنشاء منتجات بسيطة ومنتجات متغيرة مع تحديد الألوان والمقاسات والسمات المخصصة وسعر وصورة لكل متغير.',
    sortOrder: 4,
  },
];

async function ensureSeededPolicies(app: FastifyInstance): Promise<void> {
  const existing = await app.db.select({ id: platformPolicies.id }).from(platformPolicies).limit(1);
  if (existing.length > 0) {
    return;
  }
  const now = new Date();
  for (const draft of INITIAL_POLICY_DRAFTS) {
    try {
      await app.db.insert(platformPolicies).values({
        id: draft.id,
        slug: draft.slug,
        title: draft.title,
        summary: draft.summary,
        content: draft.content,
        policyType: draft.policyType,
        isPublished: false,
        isDraft: true,
        sortOrder: draft.sortOrder,
        updatedByUserId: null,
        publishedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
}

async function ensureSeededFaqs(app: FastifyInstance): Promise<void> {
  const existing = await app.db.select({ id: faqItems.id }).from(faqItems).limit(1);
  if (existing.length > 0) {
    return;
  }
  const now = new Date();
  for (const faq of INITIAL_FAQS) {
    try {
      await app.db.insert(faqItems).values({
        id: faq.id,
        audience: faq.audience,
        category: faq.category,
        question: faq.question,
        answer: faq.answer,
        sortOrder: faq.sortOrder,
        isPublished: true,
        updatedByUserId: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
}

function serializePolicy(row: typeof platformPolicies.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    content: row.content,
    policyType: row.policyType,
    isPublished: row.isPublished,
    isDraft: row.isDraft,
    sortOrder: row.sortOrder,
    publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt ?? null,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

function serializeFaq(row: typeof faqItems.$inferSelect) {
  return {
    id: row.id,
    audience: row.audience,
    category: row.category,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function registerPlatformContentRoutes(app: FastifyInstance): void {
  // Public policies list
  app.get('/policies', async () => {
    await ensureSeededPolicies(app);
    const rows = await app.db
      .select()
      .from(platformPolicies)
      .where(and(eq(platformPolicies.isPublished, true), eq(platformPolicies.isDraft, false)))
      .orderBy(asc(platformPolicies.sortOrder), asc(platformPolicies.createdAt));
    return {
      policies: rows.map(serializePolicy),
    };
  });

  // Public single policy by slug
  app.get('/policies/:slug', async (req) => {
    await ensureSeededPolicies(app);
    const { slug } = req.params as { slug: string };
    const rows = await app.db
      .select()
      .from(platformPolicies)
      .where(eq(platformPolicies.slug, slug))
      .limit(1);
    const row = rows[0];
    if (!row || !row.isPublished || row.isDraft) {
      throw notFound('POLICY_NOT_FOUND', 'policy not found');
    }
    return { policy: serializePolicy(row) };
  });

  // Public FAQs filtered by audience (buyer | seller | all)
  app.get('/faqs', async (req) => {
    await ensureSeededFaqs(app);
    const qSchema = z.object({
      audience: z.enum(['buyer', 'seller', 'all']).default('all'),
    });
    const query = parse(qSchema, req.query);
    const rows = await app.db
      .select()
      .from(faqItems)
      .where(eq(faqItems.isPublished, true))
      .orderBy(asc(faqItems.sortOrder), asc(faqItems.createdAt));
    const filtered = query.audience === 'all'
      ? rows
      : rows.filter((r) => r.audience === query.audience || r.audience === 'all');
    return {
      faqs: filtered.map(serializeFaq),
    };
  });

  // Admin policies CMS
  app.get('/admin/policies', async (req) => {
    requireRole(req, 'admin');
    await ensureSeededPolicies(app);
    const rows = await app.db
      .select()
      .from(platformPolicies)
      .orderBy(asc(platformPolicies.sortOrder), asc(platformPolicies.createdAt));
    return { policies: rows.map(serializePolicy) };
  });

  app.post('/admin/policies', async (req, reply) => {
    const { user: admin } = requireRole(req, 'admin');
    const body = parse(createPolicySchema, req.body);
    const now = new Date();
    const record = {
      id: randomUUID(),
      slug: body.slug,
      title: body.title,
      summary: body.summary,
      content: body.content,
      policyType: body.policyType,
      isPublished: body.isPublished && !body.isDraft,
      isDraft: body.isDraft,
      sortOrder: body.sortOrder,
      updatedByUserId: admin.id,
      publishedAt: body.isPublished && !body.isDraft ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await app.db.insert(platformPolicies).values(record);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('POLICY_SLUG_EXISTS', 'رابط السياسة مستخدم بالفعل');
      }
      throw err;
    }
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'policy_created',
      entity: 'platform_policy',
      entityId: record.id,
      ip: auditIp(req),
      details: { slug: record.slug, isPublished: record.isPublished },
    });
    reply.code(201);
    return { policy: serializePolicy(record) };
  });

  app.patch('/admin/policies/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const body = parse(updatePolicySchema, req.body);
    const rows = await app.db.select().from(platformPolicies).where(eq(platformPolicies.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('POLICY_NOT_FOUND', 'policy not found');

    const now = new Date();
    const nextDraft = body.isDraft ?? existing.isDraft;
    const nextPublished = (body.isPublished ?? existing.isPublished) && !nextDraft;
    const patch = {
      slug: body.slug ?? existing.slug,
      title: body.title ?? existing.title,
      summary: body.summary ?? existing.summary,
      content: body.content ?? existing.content,
      policyType: body.policyType ?? existing.policyType,
      isPublished: nextPublished,
      isDraft: nextDraft,
      sortOrder: body.sortOrder ?? existing.sortOrder,
      updatedByUserId: admin.id,
      publishedAt: nextPublished ? (existing.publishedAt ?? now) : null,
      updatedAt: now,
    };
    try {
      await app.db.update(platformPolicies).set(patch).where(eq(platformPolicies.id, existing.id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw conflict('POLICY_SLUG_EXISTS', 'رابط السياسة مستخدم بالفعل');
      }
      throw err;
    }
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'policy_updated',
      entity: 'platform_policy',
      entityId: existing.id,
      ip: auditIp(req),
      details: { slug: patch.slug, isPublished: patch.isPublished, isDraft: patch.isDraft },
    });
    return { policy: serializePolicy({ ...existing, ...patch }) };
  });

  app.delete('/admin/policies/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const rows = await app.db.select().from(platformPolicies).where(eq(platformPolicies.id, id)).limit(1);
    if (!rows[0]) throw notFound('POLICY_NOT_FOUND', 'policy not found');
    await app.db.delete(platformPolicies).where(eq(platformPolicies.id, id));
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'policy_deleted',
      entity: 'platform_policy',
      entityId: id,
      ip: auditIp(req),
    });
    return { deleted: true, id };
  });

  // Admin FAQs CMS
  app.get('/admin/faqs', async (req) => {
    requireRole(req, 'admin');
    await ensureSeededFaqs(app);
    const rows = await app.db
      .select()
      .from(faqItems)
      .orderBy(asc(faqItems.sortOrder), asc(faqItems.createdAt));
    return { faqs: rows.map(serializeFaq) };
  });

  app.post('/admin/faqs', async (req, reply) => {
    const { user: admin } = requireRole(req, 'admin');
    const body = parse(createFaqSchema, req.body);
    const now = new Date();
    const record = {
      id: randomUUID(),
      audience: body.audience,
      category: body.category,
      question: body.question,
      answer: body.answer,
      sortOrder: body.sortOrder,
      isPublished: body.isPublished,
      updatedByUserId: admin.id,
      createdAt: now,
      updatedAt: now,
    };
    await app.db.insert(faqItems).values(record);
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'faq_created',
      entity: 'faq_item',
      entityId: record.id,
      ip: auditIp(req),
    });
    reply.code(201);
    return { faq: serializeFaq(record) };
  });

  app.patch('/admin/faqs/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const body = parse(updateFaqSchema, req.body);
    const rows = await app.db.select().from(faqItems).where(eq(faqItems.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) throw notFound('FAQ_NOT_FOUND', 'faq not found');

    const patch = {
      audience: body.audience ?? existing.audience,
      category: body.category ?? existing.category,
      question: body.question ?? existing.question,
      answer: body.answer ?? existing.answer,
      sortOrder: body.sortOrder ?? existing.sortOrder,
      isPublished: body.isPublished ?? existing.isPublished,
      updatedByUserId: admin.id,
      updatedAt: new Date(),
    };
    await app.db.update(faqItems).set(patch).where(eq(faqItems.id, existing.id));
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'faq_updated',
      entity: 'faq_item',
      entityId: existing.id,
      ip: auditIp(req),
    });
    return { faq: serializeFaq({ ...existing, ...patch }) };
  });

  app.delete('/admin/faqs/:id', async (req) => {
    const { user: admin } = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const rows = await app.db.select().from(faqItems).where(eq(faqItems.id, id)).limit(1);
    if (!rows[0]) throw notFound('FAQ_NOT_FOUND', 'faq not found');
    await app.db.delete(faqItems).where(eq(faqItems.id, id));
    await writeAudit(app.db, {
      actorUserId: admin.id,
      action: 'faq_deleted',
      entity: 'faq_item',
      entityId: id,
      ip: auditIp(req),
    });
    return { deleted: true, id };
  });
}
