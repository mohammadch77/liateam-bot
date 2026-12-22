import { redirect } from 'next/navigation';
import { getCurrentUser, hasRole } from '@/server/services/session.service';
import { SupportLoginForm } from '../SupportLoginForm';

export const dynamic = 'force-dynamic';

export default async function SupportAppLoginPage() {
  const user = await getCurrentUser();
  if (user && hasRole(user, 'support')) {
    redirect('/support-app');
  }
  return <SupportLoginForm />;
}
