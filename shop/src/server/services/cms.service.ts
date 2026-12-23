import 'server-only';
import { revalidatePath } from 'next/cache';
import { sanitizeBlogHtml } from '@/lib/blog/seo';
import {
  DEFAULT_CMS_BY_SLUG,
  DEFAULT_CMS_PAGES,
  isCmsPageKey,
  type CmsPageDef,
  type CmsPageKey,
} from '@/lib/cms/default-pages';
import { AppError } from '@/lib/errors';
import { normalizeIranMobile } from '@/lib/live-chat/types';
import { authorize } from '@/server/auth/guards';
import { auditRepository } from '@/server/repositories/audit.repository';
import { cmsRepository, type CmsPageRow } from '@/server/repositories/cms.repository';
import { createTtlCache } from '@/server/ttl-cache';

export type CmsPageDTO = {
  slug: CmsPageKey;
  groupKey: CmsPageDef['groupKey'];
  groupLabel: string;
  publicPath: string;
  icon: CmsPageDef['icon'];
  title: string;
  subtitle: string;
  bodyHtml: string;
  metaTitle: string;
  metaDescription: string;
  isCustomized: boolean;
  updatedAt: string | null;
};

function mergeWithDefault(def: CmsPageDef, row?: CmsPageRow | null): CmsPageDTO {
  if (!row) {
    return {
      slug: def.slug,
      groupKey: def.groupKey,
      groupLabel: def.groupLabel,
      publicPath: def.publicPath,
      icon: def.icon,
      title: def.title,
      subtitle: def.subtitle,
      bodyHtml: def.bodyHtml,
      metaTitle: def.metaTitle,
      metaDescription: def.metaDescription,
      isCustomized: false,
      updatedAt: null,
    };
  }
  return {
    slug: def.slug,
    groupKey: def.groupKey,
    groupLabel: def.groupLabel,
    publicPath: def.publicPath,
    icon: def.icon,
    title: row.title || def.title,
    subtitle: row.subtitle ?? def.subtitle,
    bodyHtml: row.body_html || def.bodyHtml,
    metaTitle: row.meta_title || row.title || def.metaTitle,
    metaDescription: row.meta_description || def.metaDescription,
    isCustomized: true,
    updatedAt: row.updated_at.toISOString(),
  };
}

const allPagesCache = createTtlCache<Map<CmsPageKey, CmsPageDTO>>(30_000, async () => {
  const rows = await cmsRepository.listAll().catch(() => [] as CmsPageRow[]);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const out = new Map<CmsPageKey, CmsPageDTO>();
  for (const def of DEFAULT_CMS_PAGES) {
    out.set(def.slug, mergeWithDefault(def, bySlug.get(def.slug)));
  }
  return out;
});

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}

export const cmsService = {
  async getPage(slug: CmsPageKey): Promise<CmsPageDTO> {
    const map = await allPagesCache.get();
    return map.get(slug) ?? mergeWithDefault(DEFAULT_CMS_BY_SLUG.get(slug)!);
  },

  async listAll(): Promise<CmsPageDTO[]> {
    const map = await allPagesCache.get();
    return DEFAULT_CMS_PAGES.map((d) => map.get(d.slug) ?? mergeWithDefault(d));
  },

  async adminUpdatePage(
    slug: string,
    input: {
      title?: unknown;
      subtitle?: unknown;
      bodyHtml?: unknown;
      metaTitle?: unknown;
      metaDescription?: unknown;
    },
  ): Promise<CmsPageDTO> {
    const admin = await authorize('admin');
    if (!isCmsPageKey(slug)) {
      throw new AppError('NOT_FOUND', { message: 'صفحه مورد نظر یافت نشد.' });
    }
    const def = DEFAULT_CMS_BY_SLUG.get(slug)!;
    const title = cleanText(input.title, 160);
    if (title.length < 2) {
      throw new AppError('INVALID_DATA', { message: 'عنوان صفحه باید حداقل ۲ حرف باشد.' });
    }
    const subtitle = cleanText(input.subtitle, 280);
    const bodyHtml = sanitizeBlogHtml(typeof input.bodyHtml === 'string' ? input.bodyHtml : '');
    if (!bodyHtml.trim()) {
      throw new AppError('INVALID_DATA', { message: 'متن صفحه نمی‌تواند خالی باشد.' });
    }
    const metaTitle = cleanText(input.metaTitle, 140) || title;
    const metaDescription = cleanText(input.metaDescription, 260) || subtitle;

    const saved = await cmsRepository.upsert({
      slug,
      groupKey: def.groupKey,
      title,
      subtitle,
      bodyHtml,
      metaTitle,
      metaDescription,
      updatedBy: admin.id,
    });
    allPagesCache.clear();
    revalidatePath(def.publicPath);
    await auditRepository
      .record({
        actorUserId: admin.id,
        action: 'setting.update',
        entityType: 'cms_page',
        entityId: slug,
        meta: { title },
        ip: null,
      })
      .catch(() => {});
    return mergeWithDefault(def, saved);
  },

  async adminResetPage(slug: string): Promise<CmsPageDTO> {
    const admin = await authorize('admin');
    if (!isCmsPageKey(slug)) {
      throw new AppError('NOT_FOUND', { message: 'صفحه مورد نظر یافت نشد.' });
    }
    const def = DEFAULT_CMS_BY_SLUG.get(slug)!;
    await cmsRepository.deleteOverride(slug);
    allPagesCache.clear();
    revalidatePath(def.publicPath);
    await auditRepository
      .record({
        actorUserId: admin.id,
        action: 'setting.update',
        entityType: 'cms_page',
        entityId: slug,
        meta: { reset: true },
        ip: null,
      })
      .catch(() => {});
    return mergeWithDefault(def, null);
  },

  async subscribeNewsletter(rawPhone: unknown): Promise<{ message: string }> {
    const phone = normalizeIranMobile(typeof rawPhone === 'string' ? rawPhone : '');
    if (!phone || !/^09\d{9}$/.test(phone)) {
      throw new AppError('INVALID_DATA', { message: 'شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).' });
    }
    const { created } = await cmsRepository.subscribeNewsletter(phone);
    return {
      message: created
        ? 'شماره موبایل شما با موفقیت در خبرنامه پیامکی لومینا ثبت شد.'
        : 'شماره موبایل شما قبلاً در خبرنامه لومینا ثبت شده است.',
    };
  },
};
