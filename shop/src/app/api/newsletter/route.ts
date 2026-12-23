import { NextResponse } from 'next/server';
import { toAppError } from '@/lib/errors';
import { cmsService } from '@/server/services/cms.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ct = request.headers.get('content-type') || '';
  const wantsJson =
    (request.headers.get('accept') || '').includes('application/json') || ct.includes('application/json');

  let phone = '';
  try {
    if (ct.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as { phone?: unknown };
      phone = typeof body.phone === 'string' ? body.phone : '';
    } else {
      const fd = await request.formData();
      phone = String(fd.get('phone') ?? '');
    }
    const res = await cmsService.subscribeNewsletter(phone);
    if (wantsJson) {
      return NextResponse.json({ ok: true, message: res.message });
    }
    return new Response(null, {
      status: 303,
      headers: { Location: '/newsletter?joined=1', 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    const err = toAppError(e);
    if (wantsJson) {
      return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
    }
    return new Response(null, {
      status: 303,
      headers: { Location: '/newsletter', 'Cache-Control': 'no-store' },
    });
  }
}
