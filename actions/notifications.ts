'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';

export async function markNotificationReadAction(formData: FormData) {
    const session = await getSessionUser();
    if (!session) throw new Error('Sign in to access your notifications.');
    const notificationId = String(formData.get('notificationId') || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(notificationId)) throw new Error('Invalid notification.');
    const result = await getAletCloudPool().query(
        'UPDATE public.notifications SET read_at = now() WHERE id = $1 AND recipient_id = $2',
        [notificationId, session.profileId]
    );
    if (result.rowCount !== 1) throw new Error('This notification could not be marked as read.');
    revalidatePath('/notifications');
    revalidatePath('/dashboard');
}
