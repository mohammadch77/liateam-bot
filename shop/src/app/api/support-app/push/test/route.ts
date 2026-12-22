import { authorize } from '@/server/auth/guards';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportPushService } from '@/server/services/support-push.service';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const user = await authorize('support');
    const result = await supportPushService.sendTest(user.id);
    return chatJson({ ok: true, ...result });
  } catch (err) {
    return chatError(err);
  }
}
