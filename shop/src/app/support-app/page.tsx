import { redirect } from 'next/navigation';
import { getCurrentUser, hasRole } from '@/server/services/session.service';
import { liveChatService } from '@/server/services/live-chat.service';
import { LiveChatPanel } from '@/app/(site)/admin/live-chat/LiveChatPanel';
import { SupportAppChrome } from './PushManager';

export const dynamic = 'force-dynamic';

export default async function SupportAppPage({
  searchParams,
}: {
  searchParams: Promise<{ conv?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, 'support')) {
    redirect('/support-app/login');
  }
  const sp = await searchParams;
  const initial = await liveChatService.adminBootstrap({ status: 'all' });

  return (
    <SupportAppChrome operatorName={initial.currentOperator.name} isAdmin={initial.currentOperator.isAdmin}>
      <LiveChatPanel initial={initial} initialConvId={sp.conv ?? null} appMode />
    </SupportAppChrome>
  );
}
