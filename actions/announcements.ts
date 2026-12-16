'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';

export async function publishAnnouncement(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) {
        throw new Error('Administrator access is required to publish announcements.');
    }

    const title = String(formData.get('title') || '').trim();
    const message = String(formData.get('message') || '').trim();
    if (title.length < 4 || title.length > 120) throw new Error('Announcement title must be between 4 and 120 characters.');
    if (message.length < 10 || message.length > 3000) throw new Error('Announcement message must be between 10 and 3,000 characters.');

    const client = await getAletCloudPool().connect();
    try {
        await client.query('BEGIN');
        const inserted = await client.query(
            'INSERT INTO public.announcements (title, message, author_id) VALUES ($1, $2, $3) RETURNING id',
            [title, message, session.profileId]
        );
        await client.query(
            'INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata) VALUES ($1, $2, $3, $4, $5::jsonb)',
            [session.profileId, 'ANNOUNCEMENT_PUBLISHED', 'announcements', inserted.rows[0].id, JSON.stringify({ title })]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    revalidatePath('/admin/activity');
    revalidatePath('/dashboard');
    revalidatePath('/community');
    redirect('/admin/activity?published=1');
}
