'use server';

import { redirect } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { createCertificateForProgram, markParticipantCompleted, revokeCertificate } from '@/lib/store';
import { getSupabaseAdminClient, isSupabaseConfigured, shouldUseLocalStore } from '@/lib/supabase';
import { sendCertificateEmail } from '@/lib/email';

const certificatePath = '/admin/certificates';

function redirectWithError(code: string): never {
    redirect(certificatePath + '?error=' + encodeURIComponent(code));
}

export async function saveCertificateTemplateAction(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) redirect('/admin/login');

    const programId = String(formData.get('programId') || '').trim();
    const templateName = String(formData.get('templateName') || 'TIKSE TECH Classic').trim().slice(0, 100);
    const certificateTitle = String(formData.get('certificateTitle') || 'Certificate of Completion').trim().slice(0, 120);
    const subtitle = String(formData.get('subtitle') || 'This certificate is proudly presented to').trim().slice(0, 160);
    const issuerName = String(formData.get('issuerName') || 'TIKSE TECH').trim().slice(0, 100);
    const signerName = String(formData.get('signerName') || '').trim().slice(0, 100);
    const signerTitle = String(formData.get('signerTitle') || 'Authorized Signatory').trim().slice(0, 100);
    const signatureText = String(formData.get('signatureText') || signerName).trim().slice(0, 100);
    const primaryColor = String(formData.get('primaryColor') || '#123b68');
    const accentColor = String(formData.get('accentColor') || '#c49a45');
    const frameStyle = String(formData.get('frameStyle') || 'classic');
    const showOnHomepage = formData.get('showOnHomepage') === 'on';

    if (!programId || !signerName || !signatureText) redirectWithError('required');
    if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor) || !/^#[0-9a-fA-F]{6}$/.test(accentColor)) redirectWithError('colors');
    if (!['classic', 'minimal', 'ornate', 'modern', 'academic'].includes(frameStyle)) redirectWithError('frame');

    const supabase = await createSupabaseServerClient();
    const { data: program, error: programError } = await supabase.from('programs').select('id').eq('id', programId).maybeSingle();
    if (programError || !program) redirectWithError('program');

    const { data: existing, error: existingError } = await supabase.from('certificate_templates')
        .select('signature_image_path,stamp_image_path,tikse_logo_path,partner_logo_paths').eq('program_id', programId).maybeSingle();
    if (existingError) {
        console.error('[admin-certificates] Could not load existing template:', existingError);
        redirectWithError('load');
    }

    const uploadedPaths: string[] = [];
    const uploadAsset = async (value: FormDataEntryValue | null, kind: 'signature' | 'stamp' | 'logo' | 'partner', previousPath: string | null = null) => {
        if (!(value instanceof File) || value.size === 0) return previousPath;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(value.type) || value.size > 2 * 1024 * 1024) {
            throw new Error('invalid-asset');
        }
        const extension = value.type === 'image/png' ? 'png' : value.type === 'image/webp' ? 'webp' : 'jpg';
        const path = programId + '/' + kind + '-' + randomUUID() + '.' + extension;
        const { error } = await supabase.storage.from('certificate-assets').upload(path, value, {
            contentType: value.type, upsert: false, cacheControl: '3600'
        });
        if (error) {
            console.error('[admin-certificates] Asset upload failed:', { kind, code: error.name, message: error.message });
            throw new Error('asset-upload');
        }
        uploadedPaths.push(path);
        return path;
    };

    let signatureImagePath = existing?.signature_image_path || null;
    let stampImagePath = existing?.stamp_image_path || null;
    let tikseLogoPath = existing?.tikse_logo_path || null;
    let partnerLogoPaths: string[] = Array.isArray(existing?.partner_logo_paths) ? existing.partner_logo_paths : [];
    try {
        signatureImagePath = await uploadAsset(formData.get('signatureImage'), 'signature', signatureImagePath);
        stampImagePath = await uploadAsset(formData.get('stampImage'), 'stamp', stampImagePath);
        tikseLogoPath = await uploadAsset(formData.get('tikseLogoImage'), 'logo', tikseLogoPath);
        const partnerFiles = formData.getAll('partnerLogoImages').filter((file): file is File => file instanceof File && file.size > 0);
        if (partnerFiles.length > 6) throw new Error('invalid-asset');
        if (partnerFiles.length) {
            const newlyUploadedPartners = await Promise.all(partnerFiles.map(file => uploadAsset(file, 'partner')));
            partnerLogoPaths = [...partnerLogoPaths, ...newlyUploadedPartners.filter((path): path is string => Boolean(path))].slice(-6);
        }

        const { error } = await supabase.from('certificate_templates').upsert({
            program_id: programId,
            template_name: templateName,
            certificate_title: certificateTitle,
            subtitle,
            issuer_name: issuerName,
            signer_name: signerName,
            signer_title: signerTitle,
            signature_text: signatureText,
            signature_image_path: signatureImagePath,
            stamp_image_path: stampImagePath,
            tikse_logo_path: tikseLogoPath,
            partner_logo_paths: partnerLogoPaths,
            frame_style: frameStyle,
            primary_color: primaryColor,
            accent_color: accentColor,
            show_on_homepage: showOnHomepage,
            created_by: session.profileId,
            updated_at: new Date().toISOString()
        }, { onConflict: 'program_id' });

        if (error) {
            console.error('[admin-certificates] Template save failed:', { code: error.code, message: error.message, details: error.details });
            throw new Error('save');
        }
    } catch (error) {
        if (uploadedPaths.length) {
            const { error: cleanupError } = await supabase.storage.from('certificate-assets').remove(uploadedPaths);
            if (cleanupError) console.error('[admin-certificates] Temporary asset cleanup failed:', cleanupError);
        }
        const code = error instanceof Error && ['invalid-asset', 'asset-upload', 'save'].includes(error.message) ? error.message : 'save';
        redirectWithError(code);
    }

    revalidatePath(certificatePath);
    revalidatePath('/');
    redirect(certificatePath + '?template=saved');
}

export async function issueCertificateToParticipantAction(programId: string, participantId: string) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) {
        throw new Error('Admin access is required to issue certificates.');
    }
    if (!/^[0-9a-f-]{36}$/i.test(programId) || !/^[0-9a-f-]{36}$/i.test(participantId)) {
        throw new Error('Invalid program or participant selection.');
    }
    const admin = getSupabaseAdminClient();
    if (!admin) throw new Error('Certificate issuance is unavailable because the database admin connection is not configured.');

    const [enrollmentResult, acceptedResult, existingResult] = await Promise.all([
        admin.from('enrollments').select('id,status').eq('program_id', programId).eq('participant_id', participantId).maybeSingle(),
        admin.from('assignment_submissions').select('id,score').eq('program_id', programId).eq('applicant_id', participantId).eq('status', 'ACCEPTED'),
        admin.from('certificates').select('id,verification_code,certificate_number,status').eq('program_id', programId).eq('participant_id', participantId).maybeSingle()
    ]);
    if (enrollmentResult.error || acceptedResult.error || existingResult.error) {
        throw new Error('Eligibility or existing certificate records could not be checked.');
    }
    if (!enrollmentResult.data || enrollmentResult.data.status === 'DID_NOT_COMPLETE') {
        return { status: 'skipped' as const, reason: 'No eligible program enrollment was found.' };
    }
    if (!acceptedResult.data?.some(item => item.score !== null && Number(item.score) >= 70)) {
        return { status: 'skipped' as const, reason: 'A passing accepted assignment (70/100 or higher) is required.' };
    }
    if (existingResult.data) {
        return { status: 'already_issued' as const, certificateNumber: existingResult.data.certificate_number,
            verificationCode: existingResult.data.verification_code };
    }

    const completed = await markParticipantCompleted(programId, participantId);
    if (!completed) throw new Error('The participant enrollment could not be marked complete.');
    const certificate = await createCertificateForProgram(programId, participantId);
    if (!certificate) throw new Error('The certificate could not be created.');
    const [participant, program] = await Promise.all([
        admin.from('profiles').select('full_name,email').eq('id', participantId).maybeSingle(),
        admin.from('programs').select('title').eq('id', programId).maybeSingle()
    ]);
    if (participant.data?.email && program.data?.title) {
        try {
            await sendCertificateEmail({
                to: participant.data.email,
                name: participant.data.full_name || 'Participant',
                programTitle: program.data.title,
                certificateNumber: certificate.certificateNumber,
                verificationCode: certificate.verificationCode
            });
        } catch (emailError) {
            console.error('[admin-certificates] Optional bulk certificate email failed:', emailError);
        }
    }
    revalidatePath(certificatePath);
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/certificates');
    revalidatePath('/notifications');
    return { status: 'issued' as const, certificateNumber: certificate.certificateNumber, verificationCode: certificate.verificationCode };
}

export async function markCompletedAction(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Admin access is required to mark completion.');
    const programId = String(formData.get('programId') || '');
    const participantId = String(formData.get('participantId') || '');

    if (isSupabaseConfigured() && !shouldUseLocalStore()) {
        const supabase = await createSupabaseServerClient();
        const { data: accepted, error } = await supabase.from('assignment_submissions').select('id, score')
            .eq('program_id', programId).eq('applicant_id', participantId).eq('status', 'ACCEPTED');
        if (error) throw new Error('Assignment completion could not be verified.');
        if (!accepted?.some(item => item.score !== null && Number(item.score) >= 70)) {
            throw new Error('At least one assignment must be accepted with a score of 70/100 or higher before issuing a certificate.');
        }
    }

    const enrollment = await markParticipantCompleted(programId, participantId);
    if (!enrollment) throw new Error('Participant is not enrolled in this program.');
    const certificate = await createCertificateForProgram(programId, participantId);
    if (!certificate) throw new Error('Certificate could not be issued.');

    const supabase = await createSupabaseServerClient();
    const [participantResult, programResult] = await Promise.all([
        supabase.from('profiles').select('full_name,email').eq('id', participantId).maybeSingle(),
        supabase.from('programs').select('title').eq('id', programId).maybeSingle()
    ]);
    let emailSent = false;
    if (!participantResult.error && participantResult.data?.email && !programResult.error && programResult.data?.title) {
        emailSent = await sendCertificateEmail({
            to: participantResult.data.email,
            name: participantResult.data.full_name || 'Participant',
            programTitle: programResult.data.title,
            certificateNumber: certificate.certificateNumber,
            verificationCode: certificate.verificationCode
        });
    }
    revalidatePath(certificatePath);
    redirect(certificatePath + '?issued=1&email=' + (emailSent ? 'sent' : 'unavailable'));
}

export async function revokeCertificateAction(formData: FormData) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Admin access is required to revoke certificates.');
    const certificateId = String(formData.get('certificateId') || '');
    const reason = String(formData.get('reason') || 'Administrative review');
    await revokeCertificate(certificateId, reason, session.profileId);
    revalidatePath(certificatePath);
    revalidatePath('/certificates/verify');
    redirect(certificatePath + '?revoked=1');
}
