import { getAletCloudPool } from '@/lib/aletcloud-db';
import { downloadPrivateObject } from '@/lib/object-storage';
import { generateCertificatePdf } from '@/lib/certificate';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ verificationCode: string }> }) {
    const { verificationCode } = await params;
    const { rows } = await getAletCloudPool().query(
        `SELECT c.*, p.full_name AS participant_name, pr.title AS program_title,
                pr.category AS program_category, pr.duration AS program_duration,
                ct.certificate_title AS design_certificate_title, ct.subtitle, ct.issuer_name,
                ct.signer_name, ct.signer_title, ct.signature_text, ct.primary_color, ct.accent_color,
                ct.frame_style, ct.signature_image_path, ct.stamp_image_path, ct.tikse_logo_path,
                ct.partner_logo_paths
         FROM public.certificates c
         JOIN public.profiles p ON p.id = c.participant_id
         JOIN public.programs pr ON pr.id = c.program_id
         LEFT JOIN public.certificate_templates ct ON ct.program_id = c.program_id
         WHERE c.verification_code = $1 LIMIT 1`,
        [verificationCode.trim().toUpperCase()]
    );
    const record = rows[0];
    if (!record) return new Response('Certificate not found.', { status: 404 });
    if (record.status !== 'ACTIVE') return new Response('This certificate has been revoked.', { status: 410 });

    const loadAsset = async (key?: string | null) => key ? downloadPrivateObject(key) : null;
    let signatureImage: Buffer | null = null;
    let stampImage: Buffer | null = null;
    let tikseLogoImage: Buffer | null = null;
    let partnerLogoImages: Buffer[] = [];
    try {
        const partnerKeys = Array.isArray(record.partner_logo_paths) ? record.partner_logo_paths.slice(0, 6) : [];
        const [signature, stamp, logo, partners] = await Promise.all([
            loadAsset(record.signature_image_path), loadAsset(record.stamp_image_path),
            loadAsset(record.tikse_logo_path), Promise.all(partnerKeys.map((key: string) => loadAsset(key)))
        ]);
        signatureImage = signature;
        stampImage = stamp;
        tikseLogoImage = logo;
        partnerLogoImages = partners.filter((item): item is Buffer => item !== null);
    } catch {
        return new Response('Certificate signature assets could not be loaded.', { status: 500 });
    }

    const design = record.design_certificate_title ? {
        certificate_title: record.design_certificate_title, subtitle: record.subtitle, issuer_name: record.issuer_name,
        signer_name: record.signer_name, signer_title: record.signer_title, signature_text: record.signature_text,
        primary_color: record.primary_color, accent_color: record.accent_color, frame_style: record.frame_style
    } : null;
    const pdf = await generateCertificatePdf({
        participantName: record.participant_name, programName: record.program_title,
        category: record.program_category, duration: record.program_duration,
        completedAt: record.completed_at, issuedAt: record.issued_at,
        verificationCode: record.verification_code, certificateNumber: record.certificate_number,
        design, signatureImage, stampImage, tikseLogoImage, partnerLogoImages
    });
    const preview = new URL(request.url).searchParams.get('preview') === '1';
    return new Response(new Uint8Array(pdf.buffer), {
        status:  200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': (preview ? 'inline' : 'attachment') + '; filename="' + pdf.fileName + '"',
            'Cache-Control': 'private, no-store, max-age=0'
        }
    });
}
