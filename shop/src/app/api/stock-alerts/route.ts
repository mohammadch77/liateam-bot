import { NextResponse } from 'next/server';
import { toAppError } from '@/lib/errors';
import { getCurrentUser } from '@/server/services/session.service';
import { notificationService } from '@/server/services/notification.service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = Number(searchParams.get('productId'));
    const user = await getCurrentUser();
    if (!user || !Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ ok: true, signedIn: Boolean(user), subscribed: false });
    }
    const subscribed = await notificationService.isSubscribed(user.id, productId);
    return NextResponse.json({ ok: true, signedIn: true, subscribed });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { productId?: unknown };
    const res = await notificationService.toggleStockAlert(Number(body.productId));
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}
