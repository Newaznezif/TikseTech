import { redirect } from 'next/navigation';
import { getSessionUser, hasRequiredRole } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AuthCompletePage() {
    const session = await getSessionUser();
    if (!session) redirect('/login?error=oauth-failed');
    if (hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) redirect('/admin');
    redirect('/dashboard');
}
