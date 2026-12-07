import { toAppError } from '@/lib/errors';
import { crmService } from '@/server/services/crm.service';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      direction?: 'credit' | 'debit';
      amountToman?: number;
      note?: string;
    };
    const result = await crmService.adminAdjustWallet({
      userId: id,
      direction: body.direction === 'debit' ? 'debit' : 'credit',
      amountToman: Number(body.amountToman),
      note: String(body.note ?? ''),
    });
    return Response.json({ ok: true, ...result }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const appErr = toAppError(err);
    return Response.json(
      { ok: false, code: appErr.code, message: appErr.message },
      { status: appErr.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
