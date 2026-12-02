'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export async function markNotificationReadAction(formData: FormData) {
    const session = await getSessionUser();
    if (!session) throw new Error('Sign in to access your notifications.');
    const notificationId = String(formData.get('notificationId') || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(notificationId)) throw new Error('Invalid notification.');
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('recipient_id', session.profileId);
    if (error) throw new Error('This notification could not be marked as read.');
    revalidatePath('/notifications');
    revalidatePath('/dashboard');
}
