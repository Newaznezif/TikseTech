'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { canAccessProgramCommunity } from '@/lib/store';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { createObjectKey, deletePrivateObject, uploadPrivateObject } from '@/lib/object-storage';
import { sendStatusEmail } from '@/lib/email';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const SUBMISSION_TYPES = new Set([
    'application/pdf', 'application/zip', 'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);

function safeFileName(name: string) {
    return name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-100) || 'submission';
}

async function hasExpectedSignature(file: File) {
    const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (file.type === 'application/pdf') return String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
    if (file.type === 'application/zip' || file.type.includes('wordprocessingml')) {
        return bytes[0] === 0x50 && bytes[1] === 0x4b;
    }
    return file.type === 'text/plain';
}

export async function createChallengeDocument(formData: FormData) {
    const session = await getSessionUser();
    if (!hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) redirect('/admin/login');

    const programId = String(formData.get('programId') || '');
    const title = String(formData.get('title') || '').trim();
    const field = String(formData.get('field') || '').trim();
    const description = String(formData.get('description') || '').trim();
    const file = formData.get('file');

    if (!programId || title.length < 3 || field.length < 2 || !(file instanceof File)) redirect('/admin/challenges?error=invalid');
    if (file.type !== 'application/pdf' || file.size < 1 || file.size > MAX_FILE_SIZE || !(await hasExpectedSignature(file))) {
        redirect('/admin/challenges?error=invalid');
    }

    const pool = getAletCloudPool();
    const program = await pool.query('SELECT id FROM public.programs WHERE id = $1 LIMIT 1', [programId]);
    if (!program.rows[0]) redirect('/admin/challenges?error=program');

    const id = randomUUID();
    const key = createObjectKey('challenge-pdfs', programId + '/' + id + '-' + safeFileName(file.name));
    let uploaded = false;
    try {
        await uploadPrivateObject(key, Buffer.from(await file.arrayBuffer()), 'application/pdf');
        uploaded = true;
        await pool.query(
            `INSERT INTO public.challenge_documents
             (id, program_id, title, field, description, file_path, original_file_name,
              mime_type, file_size_bytes, is_published, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'application/pdf',$8,$9,$10)`,
            [id, programId, title, field, description || null, key, file.name, file.size,
                formData.get('isPublished') === 'on', session!.profileId]
        );
    } catch (error) {
        if (uploaded) {
            try { await deletePrivateObject(key); } catch (cleanupError) {
                console.error('[admin-challenges] Uploaded object cleanup failed:', cleanupError);
            }
        }
        console.error('[admin-challenges] Challenge creation failed:', error);
        redirect('/admin/challenges?error=save');
    }

    revalidatePath('/admin/challenges');
    revalidatePath('/dashboard/assignments');
    redirect('/admin/challenges?created=1');
}

export async function submitAssignment(formData: FormData) {
    const session = await getSessionUser();
    if (!session) redirect('/login');
    const challengeId = String(formData.get('challengeId') || '');
    const note = String(formData.get('submissionNote') || '').trim();
    const file = formData.get('file');
    if (!challengeId || !(file instanceof File)) throw new Error('Choose a challenge and attach your assignment.');
    if (!SUBMISSION_TYPES.has(file.type) || file.size < 1 || file.size > MAX_FILE_SIZE) {
        throw new Error('Use PDF, DOCX, ZIP, or TXT up to 10 MB.');
    }
    if (!(await hasExpectedSignature(file))) throw new Error('The file signature does not match its declared format.');
    if (note.length > 3000) throw new Error('Submission note must be 3,000 characters or fewer.');

    const challengeResult = await getAletCloudPool().query(
        'SELECT id, program_id, is_published FROM public.challenge_documents WHERE id = $1 LIMIT 1',
        [challengeId]
    );
    const challenge = challengeResult.rows[0];
    if (!challenge || !challenge.is_published) throw new Error('This challenge is not available.');
    const eligible = hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN']) ||
        await canAccessProgramCommunity(challenge.program_id, session.profileId);
    if (!eligible) throw new Error('You must be accepted into or enrolled in this program before submitting work.');

    const id = randomUUID();
    const key = createObjectKey('assignment-submissions', session.profileId + '/' + id + '-' + safeFileName(file.name));
    let uploaded = false;
    try {
        await uploadPrivateObject(key, Buffer.from(await file.arrayBuffer()), file.type);
        uploaded = true;
        await getAletCloudPool().query(
            `INSERT INTO public.assignment_submissions
             (id, challenge_id, program_id, applicant_id, file_path, original_file_name,
              mime_type, file_size_bytes, submission_note, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SUBMITTED')`,
            [id, challenge.id, challenge.program_id, session.profileId, key, file.name, file.type, file.size, note || null]
        );
    } catch (error) {
        if (uploaded) {
            try { await deletePrivateObject(key); } catch (cleanupError) {
                console.error('[assignments] Uploaded submission cleanup failed:', cleanupError);
            }
        }
        throw new Error('Assignment could not be saved. Please try again.');
    }
    revalidatePath('/dashboard/assignments');
    revalidatePath('/admin/reviews');
    redirect('/dashboard/assignments?submitted=1');
}

export async function reviewAssignment(formData: FormData) {
    const session = await getSessionUser();
    if (!hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Administrator access is required.');
    const id = String(formData.get('submissionId') || '');
    const status = String(formData.get('status') || 'UNDER_REVIEW');
    const scoreText = String(formData.get('score') || '').trim();
    const feedback = String(formData.get('feedback') || '').trim();
    const allowed = ['UNDER_REVIEW', 'NEEDS_REVISION', 'ACCEPTED', 'REJECTED'];
    if (!/^[0-9a-f-]{36}$/i.test(id) || !allowed.includes(status)) throw new Error('Invalid review request.');
    const score = scoreText === '' ? null : Number(scoreText);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) throw new Error('Score must be between 0 and 100.');
    if (status === 'ACCEPTED' && (score === null || score < 70)) throw new Error('An assignment can only be accepted with a score of at least 70/100.');
    if (feedback.length > 5000) throw new Error('Feedback must be 5,000 characters or fewer.');

    const client = await getAletCloudPool().connect();
    let recipient: { email: string; name: string; programTitle: string } | null = null;
    try {
        await client.query('BEGIN');
        const current = await client.query(
            `SELECT s.id, s.applicant_id, s.program_id, p.email, p.full_name, pr.title
             FROM public.assignment_submissions s
             JOIN public.profiles p ON p.id = s.applicant_id
             JOIN public.programs pr ON pr.id = s.program_id
             WHERE s.id = $1 FOR UPDATE OF s`,
            [id]
        );
        if (!current.rows[0]) throw new Error('Submission not found.');
        const row = current.rows[0];
        recipient = { email: row.email, name: row.full_name, programTitle: row.title };
        await client.query(
            `UPDATE public.assignment_submissions SET status = $1, score = $2, max_score = 100,
                feedback = $3, reviewer_id = $4, reviewed_at = now(), updated_at = now()
             WHERE id = $5`,
            [status, score, feedback || null, session!.profileId, id]
        );
        await client.query(
            `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
             VALUES ($1, 'ASSIGNMENT_REVIEWED', 'assignment_submissions', $2, $3::jsonb)`,
            [session!.profileId, id, JSON.stringify({ status, score })]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    if (recipient?.email) {
        try {
            await sendStatusEmail({
                to: recipient.email, name: recipient.name,
                subject: 'TIKSE TECH assignment review update',
                programTitle: recipient.programTitle, status, feedback, kind: 'assignment', score
            });
        } catch (emailError) {
            console.error('[assignments] Review saved but notification email failed:', emailError);
        }
    }
    revalidatePath('/admin/reviews');
    revalidatePath('/dashboard/assignments');
    redirect('/admin/reviews?saved=1');
}
