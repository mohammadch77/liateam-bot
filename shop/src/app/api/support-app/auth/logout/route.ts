import { chatError, chatJson } from '@/server/live-chat/http';
import { supportOperatorService } from '@/server/services/support-operator.service';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    await supportOperatorService.logout();
    return chatJson({ ok: true });
  } catch (err) {
    return chatError(err);
  }
}
