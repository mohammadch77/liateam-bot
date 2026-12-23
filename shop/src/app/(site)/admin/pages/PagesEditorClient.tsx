'use client';

import { useState, type FormEvent } from 'react';
import type { CmsPageDTO } from '@/server/services/cms.service';
import { Alert, Button, Icon } from '@/ui';
import { RichTextEditor } from '../blog/RichTextEditor';

export function PagesEditorClient({ initialPages }: { initialPages: CmsPageDTO[] }) {
  const [pages, setPages] = useState<CmsPageDTO[]>(initialPages);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialPages[0]?.slug ?? 'about');

  const current = pages.find((p) => p.slug === selectedSlug) ?? pages[0];
  const [title, setTitle] = useState(current?.title ?? '');
  const [subtitle, setSubtitle] = useState(current?.subtitle ?? '');
  const [bodyHtml, setBodyHtml] = useState(current?.bodyHtml ?? '');
  const [metaTitle, setMetaTitle] = useState(current?.metaTitle ?? '');
  const [metaDescription, setMetaDescription] = useState(current?.metaDescription ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const selectPage = (page: CmsPageDTO) => {
    setSelectedSlug(page.slug);
    setTitle(page.title);
    setSubtitle(page.subtitle);
    setBodyHtml(page.bodyHtml);
    setMetaTitle(page.metaTitle);
    setMetaDescription(page.metaDescription);
    setMsg(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!current || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/pages', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: current.slug,
          title,
          subtitle,
          bodyHtml,
          metaTitle,
          metaDescription,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMsg({ tone: 'danger', text: data.message || 'خطا در ذخیره صفحه.' });
        return;
      }
      setPages((prev) => prev.map((p) => (p.slug === current.slug ? data.page : p)));
      setMsg({ tone: 'success', text: `تغییرات صفحه «${data.page.title}» ذخیره و منتشر شد.` });
    } catch {
      setMsg({ tone: 'danger', text: 'خطا در ارتباط با سرور.' });
    } finally {
      setBusy(false);
    }
  };

  const resetDefault = async () => {
    if (!current || busy) return;
    if (!window.confirm(`متن صفحه «${current.title}» به حالت پیش‌فرض لومینا بازنشانی شود؟`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/pages', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: current.slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMsg({ tone: 'danger', text: data.message || 'بازنشانی ناموفق بود.' });
        return;
      }
      setPages((prev) => prev.map((p) => (p.slug === current.slug ? data.page : p)));
      selectPage(data.page);
      setMsg({ tone: 'success', text: 'صفحه به متن پیش‌فرض لومینا بازگردانی شد.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 290px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      {/* Pages list */}
      <aside
        style={{
          background: 'var(--color-white)',
          border: '1px solid var(--color-line)',
          borderRadius: 18,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <strong style={{ fontSize: 14, padding: '4px 6px' }}>صفحات محتوایی سایت ({pages.length})</strong>
        {pages.map((p) => {
          const active = p.slug === selectedSlug;
          return (
            <button
              key={p.slug}
              type="button"
              onClick={() => selectPage(p)}
              style={{
                textAlign: 'right',
                padding: '10px 12px',
                borderRadius: 12,
                border: active ? '1.5px solid var(--color-primary)' : '1px solid var(--color-line)',
                background: active ? 'var(--color-blush)' : 'var(--color-surface)',
                color: active ? 'var(--color-primary)' : 'var(--color-ink)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 13 }}>{p.title}</span>
              <span style={{ fontSize: 11.5, color: 'var(--color-muted)', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                <span dir="ltr">{p.publicPath}</span>
                <span>{p.isCustomized ? 'ویرایش‌شده' : 'پیش‌فرض'}</span>
              </span>
            </button>
          );
        })}
      </aside>

      {/* Editor */}
      {current && (
        <form
          onSubmit={save}
          style={{
            background: 'var(--color-white)',
            border: '1px solid var(--color-line)',
            borderRadius: 18,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>ویرایش: {current.title}</h2>
              <span dir="ltr" style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                {current.publicPath}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a
                href={current.publicPath}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--color-line-strong)',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  color: 'var(--color-ink)',
                }}
              >
                <Icon name="arrow_back" size={16} />
                مشاهده در سایت
              </a>
              {current.isCustomized && (
                <button
                  type="button"
                  onClick={() => void resetDefault()}
                  disabled={busy}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--color-danger-line)',
                    background: '#fff',
                    color: 'var(--color-danger)',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  بازگشت به پیش‌فرض
                </button>
              )}
            </div>
          </div>

          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              عنوان صفحه
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-line-strong)', fontFamily: 'inherit' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              عنوان سئو (Meta Title)
              <input
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
                style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-line-strong)', fontFamily: 'inherit' }}
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
            زیرعنوان (نمایش زیر تیتر صفحه)
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-line-strong)', fontFamily: 'inherit' }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
            توضیحات سئو (Meta Description)
            <textarea
              rows={2}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-line-strong)', fontFamily: 'inherit' }}
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>متن کامل صفحه</span>
            <RichTextEditor key={current.slug} value={bodyHtml} onChange={setBodyHtml} />
          </div>

          <div>
            <Button type="submit" disabled={busy}>
              {busy ? 'در حال ذخیره...' : 'ذخیره و انتشار تغییرات'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
