'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { sendStatusEmail } from '@/lib/email';

export async function reviewApplication(formData: FormData) {
    const session = await getSessionUser();
    if (!hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) {
        throw new Error('Administrator access is required.');
    }

    const id = String(formData.get('applicationId') || '').trim();
    const status = String(formData.get('status') || 'UNDER_REVIEW');
    const feedback = String(formData.get('feedback') || '').trim();
    const allowed = ['UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'WAITLISTED', 'REJECTED'];

    if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !allowed.includes(status)) throw new Error('Invalid application review.');
    if (feedback.length > 5000) throw new Error('Feedback must be 5,000 characters or fewer.');

    const client = await getAletCloudPool().connect();
    let details: { applicant_email: string; applicant_name: string; program_title: string } | null = null;
    try {
        await client.query('BEGIN');
        const selected = await client.query(
            `SELECT a.id, a.program_id, a.applicant_id, p.email AS applicant_email,
                    p.full_name AS applicant_name, pr.title AS program_title
             FROM public.applications a
             JOIN public.profiles p ON p.id = a.applicant_id
             JOIN public.programs pr ON pr.id = a.program_id
             WHERE a.id = $1
             FOR UPDATE OF a`,
            [id]
        );
        const application = selected.rows[0];
        if (!application) throw new Error('Application not found.');
        details = {
            applicant_email: application.applicant_email,
            applicant_name: application.applicant_name,
            program_title: application.program_title
        };

        await client.query(
            `UPDATE public.applications
             SET status = $1, admin_feedback = $2, reviewed_by = $3, reviewed_at = now()
             WHERE id = $4`,
            [status, feedback || null, session!.profileId, id]
        );

        if (status === 'ACCEPTED') {
            const enrollment = await client.query(
                `INSERT INTO public.enrollments (program_id, participant_id, status)
                 VALUES ($1, $2, 'ENROLLED')
                 ON CONFLICT (program_id, participant_id) DO NOTHING
                 RETURNING id`,
                [application.program_id, application.applicant_id]
            );
            if (enrollment.rowCount === 1) {
                await client.query(
                    'UPDATE public.programs SET current_participants = current_participants + 1, updated_at = now() WHERE id = $1',
                    [application.program_id]
                );
            }
        }

        await client.query(
            `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
             VALUES ($1, 'APPLICATION_REVIEWED', 'applications', $2, $3::jsonb)`,
            [session!.profileId, id, JSON.stringify({ status, feedback: feedback || null })]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    // Email delivery is deliberately outside the transaction. A mail-provider
    // outage must not undo a committed admission decision.
    if (details) {
        try {
            await sendStatusEmail({
                to: details.applicant_email,
                name: details.applicant_name,
                subject: 'TIKSE TECH application update',
                programTitle: details.program_title,
                status,
                feedback
            });
        } catch (emailError) {
            console.error('[application-review] Decision saved, but notification email failed:', emailError);
        }
    }

    revalidatePath('/admin/applications');
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/assignments');
    redirect('/admin/applications?saved=1');
}
