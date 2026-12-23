import 'server-only';
import { query, queryOne, type Queryable } from '@/lib/db';

export type CmsPageRow = {
  slug: string;
  group_key: string;
  title: string;
  subtitle: string;
  body_html: string;
  meta_title: string;
  meta_description: string;
  updated_at: Date;
};

export const cmsRepository = {
  async listAll(db?: Queryable): Promise<CmsPageRow[]> {
    return query<CmsPageRow>(
      'cms.list_all',
      `SELECT slug, group_key, title, subtitle, body_html, meta_title, meta_description, updated_at
         FROM cms_pages
        ORDER BY slug ASC`,
      [],
      db,
    );
  },

  async findBySlug(slug: string, db?: Queryable): Promise<CmsPageRow | null> {
    return queryOne<CmsPageRow>(
      'cms.find_by_slug',
      `SELECT slug, group_key, title, subtitle, body_html, meta_title, meta_description, updated_at
         FROM cms_pages
        WHERE slug = $1`,
      [slug],
      db,
    );
  },

  async upsert(
    input: {
      slug: string;
      groupKey: string;
      title: string;
      subtitle: string;
      bodyHtml: string;
      metaTitle: string;
      metaDescription: string;
      updatedBy: string;
    },
    db?: Queryable,
  ): Promise<CmsPageRow> {
    const row = await queryOne<CmsPageRow>(
      'cms.upsert',
      `INSERT INTO cms_pages (slug, group_key, title, subtitle, body_html, meta_title, meta_description, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (slug) DO UPDATE
         SET title = EXCLUDED.title,
             subtitle = EXCLUDED.subtitle,
             body_html = EXCLUDED.body_html,
             meta_title = EXCLUDED.meta_title,
             meta_description = EXCLUDED.meta_description,
             updated_by = EXCLUDED.updated_by,
             updated_at = now()
       RETURNING slug, group_key, title, subtitle, body_html, meta_title, meta_description, updated_at`,
      [
        input.slug,
        input.groupKey,
        input.title,
        input.subtitle,
        input.bodyHtml,
        input.metaTitle,
        input.metaDescription,
        input.updatedBy,
      ],
      db,
    );
    if (!row) throw new Error('cms upsert returned no row');
    return row;
  },

  async deleteOverride(slug: string, db?: Queryable): Promise<void> {
    await query('cms.delete_override', `DELETE FROM cms_pages WHERE slug = $1`, [slug], db);
  },

  async subscribeNewsletter(phone: string, db?: Queryable): Promise<{ created: boolean }> {
    const row = await queryOne<{ id: string }>(
      'cms.subscribe_newsletter',
      `INSERT INTO newsletter_subscribers (phone) VALUES ($1)
       ON CONFLICT (phone) DO NOTHING
       RETURNING id::text`,
      [phone],
      db,
    );
    return { created: Boolean(row) };
  },
};
