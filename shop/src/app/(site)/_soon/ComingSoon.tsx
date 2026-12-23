import type { Metadata } from 'next';
import Link from 'next/link';
import { DEFAULT_CMS_BY_SLUG, DEFAULT_CMS_PAGES, isCmsPageKey } from '@/lib/cms/default-pages';
import { getConfig } from '@/lib/config';
import { toFaDigits } from '@/lib/format/number';
import { cmsService } from '@/server/services/cms.service';
import { Breadcrumb, Button, Container, Icon } from '@/ui';
import { NewsletterSignupBox } from './NewsletterSignupBox';
import s from './cms-page.module.css';
import { COMING_SOON, type ComingSoonKey } from './sections';

export function comingSoonMetadata(key: ComingSoonKey, canonical?: string): Metadata {
  const def = isCmsPageKey(key) ? DEFAULT_CMS_BY_SLUG.get(key) : null;
  const brand = getConfig().BRAND_NAME;
  return {
    title: def ? def.metaTitle : `${COMING_SOON[key].title} | ${brand}`,
    description: def?.metaDescription,
    ...(canonical ? { alternates: { canonical } } : {}),
  };
}

export async function ComingSoon({ section }: { section: ComingSoonKey }) {
  const cfg = getConfig();
  if (!isCmsPageKey(section)) {
    const { title } = COMING_SOON[section];
    return (
      <Container className={s.page}>
        <Breadcrumb items={[{ label: 'خانه', href: '/' }, { label: title }]} />
        <div className={s.heroCard}>
          <h1 className={s.title}>{title}</h1>
          <div>
            <Button href="/" icon="home">
              بازگشت به صفحه‌ی اصلی
            </Button>
          </div>
        </div>
      </Container>
    );
  }

  const page = await cmsService.getPage(section);
  const siblings = DEFAULT_CMS_PAGES.filter((p) => p.groupKey === page.groupKey || p.slug === 'about' || p.slug === 'contact');

  return (
    <Container className={s.page}>
      <Breadcrumb items={[{ label: 'خانه', href: '/' }, { label: page.title }]} />

      <section className={s.heroCard}>
        <span className={s.kicker}>
          <Icon name={page.icon} size={16} />
          {page.groupLabel}
        </span>
        <h1 className={s.title}>{page.title}</h1>
        {page.subtitle && <p className={s.subtitle}>{page.subtitle}</p>}
      </section>

      <div className={s.contentGrid}>
        <article className={s.articleCard}>
          {section === 'contact' && (
            <div className={s.contactBoxes}>
              {cfg.SUPPORT_PHONE && (
                <div className={s.contactBox}>
                  <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>تلفن پشتیبانی</span>
                  <a href={`tel:${cfg.SUPPORT_PHONE}`} dir="ltr" style={{ fontSize: 16, fontWeight: 800, color: 'var(--color-primary)', textAlign: 'right' }}>
                    {toFaDigits(cfg.SUPPORT_PHONE)}
                  </a>
                </div>
              )}
              <div className={s.contactBox}>
                <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>وب‌سایت رسمی</span>
                <strong dir="ltr" style={{ fontSize: 15, textAlign: 'right' }}>www.luminacare.ir</strong>
              </div>
              <div className={s.contactBox}>
                <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>ساعات پاسخ‌گویی</span>
                <strong style={{ fontSize: 14 }}>همه‌روزه ۹ تا ۲۱ (چت آنلاین ۲۴ ساعته)</strong>
              </div>
            </div>
          )}

          <div className={s.prose} dangerouslySetInnerHTML={{ __html: page.bodyHtml }} />

          {section === 'newsletter' && <NewsletterSignupBox />}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
            <Button href="/shop" icon="shopping_bag">
              مشاهده محصولات لومینا
            </Button>
            <Button href="/shop/packs" variant="outline" icon="spa">
              مشاهده پک‌های کاربردی
            </Button>
          </div>
        </article>

        <aside className={s.sideCard}>
          <h2 className={s.sideTitle}>صفحات راهنما و معرفی</h2>
          <nav className={s.sideList} aria-label="سایر صفحات">
            {siblings.map((item) => (
              <Link
                key={item.slug}
                href={item.publicPath}
                className={`${s.sideLink} ${item.slug === page.slug ? s.sideLinkActive : ''}`}
              >
                <span>{item.title}</span>
                <Icon name="arrow_back" size={16} />
              </Link>
            ))}
          </nav>
        </aside>
      </div>
    </Container>
  );
}
