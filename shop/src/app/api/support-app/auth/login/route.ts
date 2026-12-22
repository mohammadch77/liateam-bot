import { requestMeta } from '@/server/http/request';
import { chatError, chatJson } from '@/server/live-chat/http';
import { supportOperatorService } from '@/server/services/support-operator.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      username?: unknown;
      password?: unknown;
    };
    const meta = await requestMeta();
    const isAndroidApk = request.headers.get('x-support-app-client') === 'android-apk';
    const data = await supportOperatorService.login(
      { username: body.username, password: body.password },
      meta,
      { includeToken: isAndroidApk },
    );
    return chatJson({ ok: true, ...data });
  } catch (err) {
    return chatError(err);
  }
}
