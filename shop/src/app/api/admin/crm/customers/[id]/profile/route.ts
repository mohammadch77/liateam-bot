import { toAppError } from '@/lib/errors';
import { crmService } from '@/server/services/crm.service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      stage?: string;
      tags?: string[];
      nextFollowUpAt?: string | null;
      accountStatus?: 'active' | 'disabled';
    };

    if (body.accountStatus === 'active' || body.accountStatus === 'disabled') {
      await crmService.adminSetCustomerStatus(id, body.accountStatus);
    }
    if (body.stage !== undefined || body.tags !== undefined || body.nextFollowUpAt !== undefined) {
      await crmService.adminUpdateCustomerProfile(id, body);
    }

    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const appErr = toAppError(err);
    return Response.json(
      { ok: false, code: appErr.code, message: appErr.message },
      { status: appErr.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
