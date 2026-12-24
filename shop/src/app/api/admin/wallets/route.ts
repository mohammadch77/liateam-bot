import { toAppError } from '@/lib/errors';
import { walletAdminService } from '@/server/services/wallet-admin.service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const userId = url.searchParams.get('userId');
    if (userId) {
      const entries = await walletAdminService.userLedger(userId);
      return Response.json({ ok: true, entries }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const data = await walletAdminService.overview();
    return Response.json({ ok: true, data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const appErr = toAppError(err);
    return Response.json(
      { ok: false, code: appErr.code, message: appErr.message },
      { status: appErr.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      userId?: string;
      direction?: 'credit' | 'debit';
      amountToman?: number;
      note?: string;
    };
    const result = await walletAdminService.adjustWallet({
      userId: String(body.userId ?? ''),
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
