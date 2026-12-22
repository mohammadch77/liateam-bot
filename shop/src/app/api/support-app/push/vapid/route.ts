import { authorize } from '@/server/auth/guards';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportPushService } from '@/server/services/support-push.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await authorize('support');
    const publicKey = await supportPushService.getPublicKey();
    return chatJson({ ok: true, publicKey });
  } catch (err) {
    return chatError(err);
  }
}
