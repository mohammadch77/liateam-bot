import { NextResponse } from 'next/server';
import { toAppError } from '@/lib/errors';
import { notificationService } from '@/server/services/notification.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await notificationService.inboxForCurrentUser();
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      id?: string;
      productId?: number;
    };
    if (body.action === 'read' && body.id) {
      await notificationService.markRead(String(body.id));
    } else if (body.action === 'read_all') {
      await notificationService.markAllRead();
    } else if (body.action === 'remove_alert' && body.productId) {
      await notificationService.removeAlert(Number(body.productId));
    }
    const data = await notificationService.inboxForCurrentUser();
    return NextResponse.json({ ok: true, ...data });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}
