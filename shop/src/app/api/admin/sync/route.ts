import { NextResponse } from 'next/server';
import { toAppError } from '@/lib/errors';
import { syncAdminService } from '@/server/services/sync-admin.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await syncAdminService.dashboard();
    return NextResponse.json({ ok: true, data });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'manual_run') {
      const res = await syncAdminService.requestManualRun();
      return NextResponse.json({ ok: true, message: res.message, data: await syncAdminService.dashboard() });
    }
    if (action === 'save_setting') {
      await syncAdminService.saveSetting(String(body.key ?? ''), body.value);
      return NextResponse.json({ ok: true, message: 'تنظیم ذخیره شد.', data: await syncAdminService.dashboard() });
    }
    if (action === 'save_schedule') {
      await syncAdminService.saveSchedule({
        paused: typeof body.paused === 'boolean' ? body.paused : undefined,
        windows: body.windows as { day_start: string; evening_start: string; night_start: string } | undefined,
        intervals: body.intervals as Record<string, number> | undefined,
      });
      return NextResponse.json({ ok: true, message: 'زمان‌بندی ربات ذخیره شد.', data: await syncAdminService.dashboard() });
    }
    if (action === 'create_invite') {
      const role = body.role === 'admin' ? 'admin' : 'viewer';
      const invite = await syncAdminService.createMessengerInvite(role);
      return NextResponse.json({ ok: true, invite });
    }
    if (action === 'set_chat_role') {
      const role = body.role === 'admin' ? 'admin' : 'viewer';
      await syncAdminService.setChatRole(Number(body.chatId), role);
      return NextResponse.json({ ok: true, message: 'نقش کاربر تغییر یافت.', data: await syncAdminService.dashboard() });
    }
    if (action === 'remove_chat') {
      await syncAdminService.removeChat(Number(body.chatId));
      return NextResponse.json({ ok: true, message: 'اتصال حذف شد.', data: await syncAdminService.dashboard() });
    }
    return NextResponse.json({ ok: false, message: 'عملیات ناشناخته است.' }, { status: 400 });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ ok: false, message: err.message }, { status: err.status });
  }
}
