'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { createAssetObjectKey, deletePrivateObject, uploadPrivateObject } from '@/lib/object-storage';
import { createCertificateForProgram, markParticipantCompleted, revokeCertificate } from '@/lib/store';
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

    const pool = getAletCloudPool();
    const program = await pool.query('SELECT id FROM public.programs WHERE id = $1 LIMIT 1', [programId]);
    if (!program.rows[0]) redirectWithError('program');

    const existingResult = await pool.query(
        `SELECT signature_image_path, stamp_image_path, tikse_logo_path, partner_logo_paths
         FROM public.certificate_templates WHERE program_id = $1 LIMIT 1`,
        [programId]
    );
    const existing = existingResult.rows[0];
    const uploadedPaths: string[] = [];
    const uploadAsset = async (value: FormDataEntryValue | null, kind: 'signature' | 'stamp' | 'logo' | 'partner', previousPath: string | null = null) => {
        if (!(value instanceof File) || value.size === 0) return previousPath;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(value.type) || value.size > 2 * 1024 * 1024) {
            throw new Error('invalid-asset');
        }
        const extension = value.type === 'image/png' ? 'png' : value.type === 'image/webp' ? 'webp' : 'jpg';
        const key = createAssetObjectKey(programId, kind, extension);
        await uploadPrivateObject(key, Buffer.from(await value.arrayBuffer()), value.type);
        uploadedPaths.push(key);
        return key;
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
            const newPartners = await Promise.all(partnerFiles.map(file => uploadAsset(file, 'partner')));
            partnerLogoPaths = [...partnerLogoPaths, ...newPartners.filter((key): key is string => Boolean(key))].slice(-6);
        }

        await pool.query(
            `INSERT INTO public.certificate_templates
             (program_id, template_name, certificate_title, subtitle, issuer_name, signer_name, signer_title,
              signature_text, signature_image_path, stamp_image_path, tikse_logo_path, partner_logo_paths,
              frame_style, primary_color, accent_color, show_on_homepage, created_by, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,now())
             ON CONFLICT (program_id) DO UPDATE SET
              template_name = EXCLUDED.template_name, certificate_title = EXCLUDED.certificate_title,
              subtitle = EXCLUDED.subtitle, issuer_name = EXCLUDED.issuer_name, signer_name = EXCLUDED.signer_name,
              signer_title = EXCLUDED.signer_title, signature_text = EXCLUDED.signature_text,
              signature_image_path = EXCLUDED.signature_image_path, stamp_image_path = EXCLUDED.stamp_image_path,
              tikse_logo_path = EXCLUDED.tikse_logo_path, partner_logo_paths = EXCLUDED.partner_logo_paths,
              frame_style = EXCLUDED.frame_style, primary_color = EXCLUDED.primary_color,
              accent_color = EXCLUDED.accent_color, show_on_homepage = EXCLUDED.show_on_homepage,
              updated_at = now()`,
            [programId, templateName, certificateTitle, subtitle, issuerName, signerName, signerTitle,
                signatureText, signatureImagePath, stampImagePath, tikseLogoPath, JSON.stringify(partnerLogoPaths),
                frameStyle, primaryColor, accentColor, showOnHomepage, session.profileId]
        );
    } catch (error) {
        await Promise.all(uploadedPaths.map(async key => {
            try { await deletePrivateObject(key); } catch (cleanupError) {
                console.error('[admin-certificates] Temporary asset cleanup failed:', cleanupError);
            }
        }));
        const code = error instanceof Error && ['invalid-asset'].includes(error.message) ? error.message : 'asset-upload';
        redirectWithError(code);
    }

    revalidatePath(certificatePath);
    revalidatePath('/');
    redirect(certificatePath + '?template=saved');
}

async function getCertificateEligibility(programId: string, participantId: string) {
    const [enrollment, accepted, existing] = await Promise.all([
        getAletCloudPool().query('SELECT id,status FROM public.enrollments WHERE program_id = $1 AND participant_id = $2 LIMIT 1', [programId, participantId]),
        getAletCloudPool().query(
            `SELECT id, score FROM public.assignment_submissions
             WHERE program_id = $1 AND applicant_id = $2 AND status = 'ACCEPTED'`,
            [programId, participantId]
        ),
        getAletCloudPool().query(
            'SELECT id, verification_code, certificate_number, status FROM public.certificates WHERE program_id = $1 AND participant_id = $2 LIMIT 1',
            [programId, participantId]
        )
    ]);
    return { enrollment: enrollment.rows[0], accepted: accepted.rows, existing: existing.rows[0] };
}

export async function issueCertificateToParticipantAction(programId: string, participantId: string) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) throw new Error('Admin access is required to issue certificates.');
    if (!/^[0-9a-f-]{36}$/i.test(programId) || !/^[0-9a-f-]{36}$/i.test(participantId)) {
        throw new Error('Invalid program or participant selection.');
    }

    const { enrollment, accepted, existing } = await getCertificateEligibility(programId, participantId);
    if (!enrollment || enrollment.status === 'DID_NOT_COMPLETE') return { status: 'skipped' as const, reason: 'No eligible program enrollment was found.' };
    if (!accepted.some((item: { score: string | number | null }) => item.score !== null && Number(item.score) >= 70)) {
        return { status: 'skipped' as const, reason: 'A passing accepted assignment (70/100 or higher) is required.' };
    }
    if (existing) return { status: 'already_issued' as const, certificateNumber: existing.certificate_number, verificationCode: existing.verification_code };

    const completed = await markParticipantCompleted(programId, participantId);
    if (!completed) throw new Error('The participant enrollment could not be marked complete.');
    const certificate = await createCertificateForProgram(programId, participantId);
    if (!certificate) throw new Error('The certificate could not be created.');

    const details = await getAletCloudPool().query(
        `SELECT p.full_name, p.email, pr.title
         FROM public.profiles p CROSS JOIN public.programs pr
         WHERE p.id = $1 AND pr.id = $2`,
        [participantId, programId]
    );
    const person = details.rows[0];
    if (person?.email) {
        try {
            await sendCertificateEmail({
                to: person.email, name: person.full_name || 'Participant', programTitle: person.title,
                certificateNumber: certificate.certificateNumber, verificationCode: certificate.verificationCode
            });
        } catch (emailError) {
            console.error('[admin-certificates] Certificate issued but email failed:', emailError);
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
    if (!/^[0-9a-f-]{36}$/i.test(programId) || !/^[0-9a-f-]{36}$/i.test(participantId)) throw new Error('Invalid program or participant.');

    const { accepted } = await getCertificateEligibility(programId, participantId);
    if (!accepted.some((item: { score: string | number | null }) => item.score !== null && Number(item.score) >= 70)) {
        throw new Error('At least one assignment must be accepted with a score of 70/100 or higher before issuing a certificate.');
    }

    const enrollment = await markParticipantCompleted(programId, participantId);
    if (!enrollment) throw new Error('Participant is not enrolled in this program.');
    const certificate = await createCertificateForProgram(programId, participantId);
    if (!certificate) throw new Error('Certificate could not be issued.');

    const details = await getAletCloudPool().query(
        `SELECT p.full_name, p.email, pr.title
         FROM public.profiles p CROSS JOIN public.programs pr
         WHERE p.id = $1 AND pr.id = $2`,
        [participantId, programId]
    );
    const person = details.rows[0];
    let emailSent = false;
    if (person?.email) {
        emailSent = await sendCertificateEmail({
            to: person.email, name: person.full_name || 'Participant', programTitle: person.title,
            certificateNumber: certificate.certificateNumber, verificationCode: certificate.verificationCode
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
    if (!/^[0-9a-f-]{36}$/i.test(certificateId)) throw new Error('Invalid certificate.');
    await revokeCertificate(certificateId, reason, session.profileId);
    revalidatePath(certificatePath);
    revalidatePath('/certificates/verify');
    redirect(certificatePath + '?revoked=1');
}
