'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { canAccessProgramCommunity } from '@/lib/store';
import { getSupabaseAdminClient } from '@/lib/supabase';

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

    if (!programId || title.length < 3 || field.length < 2 || !(file instanceof File)) {
        redirect('/admin/challenges?error=invalid');
    }
    if (file.type !== 'application/pdf' || file.size < 1 || file.size > MAX_FILE_SIZE || !(await hasExpectedSignature(file))) {
        redirect('/admin/challenges?error=invalid');
    }

    // Use the signed-in administrator's Supabase session. The production RLS
    // policies already grant admins access to programs, challenge_documents,
    // and the private challenge-pdfs bucket; this avoids depending on a
    // separately configured service-role secret in the app runtime.
    let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    try {
        supabase = await createSupabaseServerClient();
    } catch (error) {
        console.error('[admin-challenges] Could not initialize the authenticated Supabase client:', error);
        redirect('/admin/challenges?error=configuration');
    }

    const { data: program, error: programError } = await supabase.from('programs')
        .select('id').eq('id', programId).maybeSingle();
    if (programError || !program) {
        console.error('[admin-challenges] Program lookup failed:', programError);
        redirect('/admin/challenges?error=program');
    }

    const id = randomUUID();
    const path = programId + '/' + id + '-' + safeFileName(file.name);
    let uploadCompleted = false;

    try {
        // Pass a Node Buffer rather than the multipart File object to ensure
        // consistent request-body handling in the production Node runtime.
        const fileBody = Buffer.from(await file.arrayBuffer());
        const { error: uploadError } = await supabase.storage.from('challenge-pdfs').upload(path, fileBody, {
            contentType: 'application/pdf',
            upsert: false
        });
        if (uploadError) {
            console.error('[admin-challenges] Storage upload failed:', {
                message: uploadError.message,
                name: uploadError.name,
                status: (uploadError as { statusCode?: string }).statusCode
            });
            redirect('/admin/challenges?error=storage');
        }
        uploadCompleted = true;

        const { error: insertError } = await supabase.from('challenge_documents').insert({
            id, program_id: programId, title, field, description, file_path: path,
            original_file_name: file.name, mime_type: 'application/pdf', file_size_bytes: file.size,
            is_published: formData.get('isPublished') === 'on', created_by: session!.profileId
        });
        if (insertError) {
            console.error('[admin-challenges] Challenge insert failed:', insertError);
            const { error: cleanupError } = await supabase.storage.from('challenge-pdfs').remove([path]);
            if (cleanupError) console.error('[admin-challenges] Temporary PDF cleanup failed:', cleanupError);
            redirect('/admin/challenges?error=save');
        }
    } catch (error) {
        // Next.js redirect is implemented as a thrown control-flow signal.
        if (error && typeof error === 'object' && 'digest' in error &&
            typeof (error as { digest?: unknown }).digest === 'string' &&
            (error as { digest: string }).digest.startsWith('NEXT_REDIRECT')) {
            throw error;
        }
        console.error('[admin-challenges] Unexpected challenge creation failure:', error);
        if (uploadCompleted) {
            const { error: cleanupError } = await supabase.storage.from('challenge-pdfs').remove([path]);
            if (cleanupError) console.error('[admin-challenges] Temporary PDF cleanup failed:', cleanupError);
        }
        redirect('/admin/challenges?error=unexpected');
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

    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Supabase server credentials are not configured.');
    const { data: challenge, error: challengeError } = await admin.from('challenge_documents')
        .select('id, program_id, is_published').eq('id', challengeId).maybeSingle();
    if (challengeError || !challenge || !challenge.is_published) throw new Error('This challenge is not available.');
    const eligible = hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN']) ||
        await canAccessProgramCommunity(challenge.program_id, session.profileId);
    if (!eligible) throw new Error('You must be accepted into or enrolled in this program before submitting work.');

    const id = randomUUID();
    const path = session.profileId + '/' + id + '-' + safeFileName(file.name);
    const { error: uploadError } = await admin.storage.from('assignment-submissions').upload(path, file, {
        contentType: file.type, upsert: false
    });
    if (uploadError) throw new Error('Assignment upload failed: ' + uploadError.message);

    const { error: insertError } = await admin.from('assignment_submissions').insert({
        id, challenge_id: challenge.id, program_id: challenge.program_id, applicant_id: session.profileId,
        file_path: path, original_file_name: file.name, mime_type: file.type, file_size_bytes: file.size,
        submission_note: note || null, status: 'SUBMITTED'
    });
    if (insertError) {
        await admin.storage.from('assignment-submissions').remove([path]);
        throw new Error('Assignment record could not be saved: ' + insertError.message);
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
    if (!id || !allowed.includes(status)) throw new Error('Invalid review request.');
    const score = scoreText === '' ? null : Number(scoreText);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) throw new Error('Score must be between 0 and 100.');
    if (status === 'ACCEPTED' && (score === null || score < 70)) throw new Error('An assignment can only be accepted with a score of at least 70/100.');
    if (feedback.length > 5000) throw new Error('Feedback must be 5,000 characters or fewer.');

    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Supabase server credentials are not configured.');
    const { data, error } = await admin.from('assignment_submissions').update({
        status, score, max_score: 100, feedback: feedback || null,
        reviewer_id: session!.profileId, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString()
    }).eq('id', id).select('id, applicant_id, program_id').single();
    if (error || !data) throw new Error('Could not save the review: ' + (error?.message || 'Submission not found.'));
    await admin.from('audit_logs').insert({
        actor: session!.profileId, action: 'ASSIGNMENT_REVIEWED', entity: 'assignment_submissions',
        entity_id: id, metadata: { status, score }
    });
    const [participantResult, programResult] = await Promise.all([
        admin.from('profiles').select('full_name,email').eq('id', data.applicant_id).maybeSingle(),
        admin.from('programs').select('title').eq('id', data.program_id).maybeSingle()
    ]);
    if (participantResult.data?.email && programResult.data?.title) {
        const { sendStatusEmail } = await import('@/lib/email');
        await sendStatusEmail({ to: participantResult.data.email, name: participantResult.data.full_name,
            subject: 'TIKSE TECH assignment review update', programTitle: programResult.data.title, status, feedback, kind: 'assignment', score });
    }
    revalidatePath('/admin/reviews');
    revalidatePath('/dashboard/assignments');
    redirect('/admin/reviews?saved=1');
}
