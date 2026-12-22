import { requestMeta } from '@/server/http/request';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportOperatorService } from '@/server/services/support-operator.service';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => ({}))) as {
      displayName?: unknown;
      password?: unknown;
      isActive?: unknown;
      role?: unknown;
    };
    const meta = await requestMeta();
    const operator = await supportOperatorService.adminUpdate(id, body, meta);
    return chatJson({ ok: true, operator });
  } catch (err) {
    return chatError(err);
  }
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const meta = await requestMeta();
    await supportOperatorService.adminDelete(id, meta);
    return chatJson({ ok: true });
  } catch (err) {
    return chatError(err);
  }
}
