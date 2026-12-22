import { requestMeta } from '@/server/http/request';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportOperatorService } from '@/server/services/support-operator.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const operators = await supportOperatorService.adminList();
    return chatJson({ ok: true, operators });
  } catch (err) {
    return chatError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      username?: unknown;
      password?: unknown;
      displayName?: unknown;
      role?: unknown;
      phone?: unknown;
    };
    const meta = await requestMeta();
    const operator = await supportOperatorService.adminCreate(body, meta);
    return chatJson({ ok: true, operator }, 201);
  } catch (err) {
    return chatError(err);
  }
}
