import { NextResponse } from 'next/server';
import { toAppError } from '@/lib/errors';
import { authorize } from '@/server/auth/guards';
import { cmsService } from '@/server/services/cms.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await authorize('admin');
    const pages = await cmsService.listAll();
    return NextResponse.json({ ok: true, pages });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      slug?: string;
      title?: unknown;
      subtitle?: unknown;
      bodyHtml?: unknown;
      metaTitle?: unknown;
      metaDescription?: unknown;
    };
    const page = await cmsService.adminUpdatePage(String(body.slug ?? ''), body);
    return NextResponse.json({ ok: true, page });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { slug?: string };
    const page = await cmsService.adminResetPage(String(body.slug ?? ''));
    return NextResponse.json({ ok: true, page });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}
