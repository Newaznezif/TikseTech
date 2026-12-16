'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { createProgramRecord } from '@/lib/store';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { programSchema } from '@/lib/validation';

export async function createProgram(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Admin access is required to create programs.');

    const payload = {
        title: String(formData.get('title') || ''),
        category: String(formData.get('category') || ''),
        shortDescription: String(formData.get('shortDescription') || ''),
        description: String(formData.get('description') || ''),
        duration: String(formData.get('duration') || ''),
        difficulty: String(formData.get('difficulty') || 'Beginner'),
        startDate: String(formData.get('startDate') || ''),
        endDate: String(formData.get('endDate') || ''),
        applicationDeadline: String(formData.get('applicationDeadline') || ''),
        availableSeats: Number(formData.get('availableSeats') || 20),
        status: String(formData.get('status') || 'DRAFT'),
        communityUrl: String(formData.get('communityUrl') || '')
    };
    const parsed = programSchema.safeParse(payload);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || 'Invalid program data');

    const program = await createProgramRecord({
        title: parsed.data.title,
        slug: parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        category: parsed.data.category,
        shortDescription: parsed.data.shortDescription,
        description: parsed.data.description,
        duration: parsed.data.duration,
        difficulty: parsed.data.difficulty,
        deliveryMode: 'REMOTE',
        eligibility: 'WORLDWIDE',
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        applicationDeadline: parsed.data.applicationDeadline,
        availableSeats: parsed.data.availableSeats,
        status: parsed.data.status,
        skills: ['Problem solving', 'Collaboration'],
        learningOutcomes: ['Build confidence', 'Complete guided learning'],
        requirements: ['Access to a stable internet connection'],
        applicationQuestions: ['Why do you want to join this program?'],
        communityUrl: parsed.data.communityUrl || undefined,
        communityPlatform: parsed.data.communityUrl ? 'DISCORD' : undefined
    });

    if (process.env.DATABASE_URL) {
        await getAletCloudPool().query(
            `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
             VALUES ($1, 'PROGRAM_CREATED', 'programs', $2, $3::jsonb)`,
            [session.profileId, program.id, JSON.stringify({ title: program.title, status: program.status })]
        );
    }
    revalidatePath('/admin');
    revalidatePath('/admin/programs');
    revalidatePath('/programs');
    revalidatePath('/');
    redirect('/admin/programs?saved=created');
}

export async function updateProgram(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Admin access is required to update programs.');

    const id = String(formData.get('programId') || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        throw new Error('A valid program record is required.');
    }
    const payload = {
        title: String(formData.get('title') || '').trim(),
        category: String(formData.get('category') || '').trim(),
        shortDescription: String(formData.get('shortDescription') || '').trim(),
        description: String(formData.get('description') || '').trim(),
        duration: String(formData.get('duration') || '').trim(),
        difficulty: String(formData.get('difficulty') || 'Beginner'),
        startDate: String(formData.get('startDate') || ''),
        endDate: String(formData.get('endDate') || ''),
        applicationDeadline: String(formData.get('applicationDeadline') || ''),
        availableSeats: Number(formData.get('availableSeats') || 1),
        status: String(formData.get('status') || 'DRAFT'),
        communityUrl: String(formData.get('communityUrl') || '').trim()
    };
    const parsed = programSchema.safeParse(payload);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || 'Invalid program data.');
    if (parsed.data.startDate > parsed.data.endDate) throw new Error('Program end date must be after its start date.');
    if (!process.env.DATABASE_URL) throw new Error('Program editing requires the PostgreSQL database.');

    const client = await getAletCloudPool().connect();
    try {
        await client.query('BEGIN');
        const updated = await client.query(
            `UPDATE public.programs SET title = $1, category = $2, short_description = $3,
              description = $4, duration = $5, difficulty = $6, start_date = $7, end_date = $8,
              application_deadline = $9, available_seats = $10, status = $11, community_url = $12,
              community_platform = $13, updated_at = now()
             WHERE id = $14 RETURNING id`,
            [parsed.data.title, parsed.data.category, parsed.data.shortDescription, parsed.data.description,
                parsed.data.duration, parsed.data.difficulty, parsed.data.startDate, parsed.data.endDate,
                parsed.data.applicationDeadline, parsed.data.availableSeats, parsed.data.status,
                parsed.data.communityUrl || null, parsed.data.communityUrl ? 'DISCORD' : null, id]
        );
        if (!updated.rows[0]) throw new Error('Program not found.');
        await client.query(
            `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
             VALUES ($1, 'PROGRAM_UPDATED', 'programs', $2, $3::jsonb)`,
            [session.profileId, id, JSON.stringify({ title: parsed.data.title, status: parsed.data.status })]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    revalidatePath('/admin');
    revalidatePath('/admin/programs');
    revalidatePath('/programs');
    revalidatePath('/programs/' + String(formData.get('slug') || ''));
    revalidatePath('/');
    redirect('/admin/programs?saved=updated');
}
