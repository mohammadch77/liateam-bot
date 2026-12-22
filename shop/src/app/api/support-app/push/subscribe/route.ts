import { AppError } from '@/lib/errors';
import { authorize } from '@/server/auth/guards';
import { requestMeta } from '@/server/http/request';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportPushService } from '@/server/services/support-push.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await authorize('support');
    const body = (await request.json().catch(() => ({}))) as {
      subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
      platform?: unknown;
    };
    const endpoint = typeof body.subscription?.endpoint === 'string' ? body.subscription.endpoint : '';
    const p256dh = typeof body.subscription?.keys?.p256dh === 'string' ? body.subscription.keys.p256dh : '';
    const auth = typeof body.subscription?.keys?.auth === 'string' ? body.subscription.keys.auth : '';

    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      throw new AppError('INVALID_DATA', { message: 'اطلاعات اشتراک پوش نوتیفیکیشن نامعتبر است.' });
    }
    const meta = await requestMeta();
    await supportPushService.subscribe(
      user.id,
      { endpoint, keys: { p256dh, auth } },
      { platform: typeof body.platform === 'string' ? body.platform : 'web', userAgent: meta.userAgent },
    );
    return chatJson({ ok: true });
  } catch (err) {
    return chatError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await authorize('support');
    const body = (await request.json().catch(() => ({}))) as { endpoint?: unknown };
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    if (endpoint) {
      await supportPushService.unsubscribe(user.id, endpoint);
    }
    return chatJson({ ok: true });
  } catch (err) {
    return chatError(err);
  }
}
