import { chatError } from '@/server/live-chat/http';
import { createSseResponse } from '@/server/live-chat/realtime';
import { supportOperatorService } from '@/server/services/support-operator.service';

export const dynamic = 'force-dynamic';

/**
 * Real-time SSE stream for the Android APK native background notification service.
 * Authenticates via standard session cookie OR `Authorization: Bearer <sessionToken>`.
 */
export async function GET(request: Request) {
  try {
    await supportOperatorService.authorizeBearerOrCookie(request.headers.get('authorization'));
    return createSseResponse('staff', request.signal);
  } catch (err) {
    return chatError(err);
  }
}
