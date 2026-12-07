import { toAppError } from '@/lib/errors';
import { crmService } from '@/server/services/crm.service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const data = await crmService.affiliateSubCustomerDetail(id);
    return Response.json({ ok: true, ...data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const appErr = toAppError(err);
    return Response.json(
      { ok: false, code: appErr.code, message: appErr.message },
      { status: appErr.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
