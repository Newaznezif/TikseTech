import { NextRequest } from 'next/server';
import { deflateRawSync } from 'node:zlib';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { downloadPrivateObject } from '@/lib/object-storage';
import { generateCertificatePdf } from '@/lib/certificate';

export const runtime = 'nodejs';

function crc32(buffer: Buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files: { name: string; data: Buffer }[]) {
    const local: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    for (const file of files) {
        const name = Buffer.from(file.name.replace(/[^a-zA-Z0-9._-]/g, '_'));
        const compressed = deflateRawSync(file.data);
        const crc = crc32(file.data);
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50, 0);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(8, 8);
        header.writeUInt32LE(crc, 14);
        header.writeUInt32LE(compressed.length, 18);
        header.writeUInt32LE(file.data.length, 22);
        header.writeUInt16LE(name.length, 26);
        local.push(header, name, compressed);

        const directory = Buffer.alloc(46);
        directory.writeUInt32LE(0x02014b50, 0);
        directory.writeUInt16LE(20, 4);
        directory.writeUInt16LE(20, 6);
        directory.writeUInt16LE(8, 10);
        directory.writeUInt32LE(crc, 16);
        directory.writeUInt32LE(compressed.length, 20);
        directory.writeUInt32LE(file.data.length, 24);
        directory.writeUInt16LE(name.length, 28);
        directory.writeUInt32LE(offset, 42);
        central.push(directory, name);
        offset += header.length + name.length + compressed.length;
    }
    const centralBuffer = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(centralBuffer.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...local, centralBuffer, end]);
}

export async function POST(request: NextRequest) {
    const session = await getSessionUser();
    if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) {
        return new Response('Administrator access is required.', { status: 403 });
    }

    let ids: string[] = [];
    try {
        const body: unknown = await request.json();
        const values: unknown[] = typeof body === 'object' && body !== null &&
            'certificateIds' in body && Array.isArray(body.certificateIds) ? body.certificateIds : [];
        ids = Array.from(new Set(values.filter((id): id is string =>
            typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)))).slice(0, 500);
    } catch {
        return new Response('Invalid request body.', { status: 400 });
    }
    if (!ids.length) return new Response('Select at least one certificate.', { status: 400 });

    const { rows: certificates } = await getAletCloudPool().query(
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
         WHERE c.id = ANY($1::uuid[]) AND c.status = 'ACTIVE'`,
        [ids]
    );
    if (!certificates.length) return new Response('No active certificates were found.', { status: 404 });

    const files: { name: string; data: Buffer }[] = [];
    for (const certificate of certificates) {
        const loadAsset = async (key?: string | null) => key ? downloadPrivateObject(key) : null;
        try {
            const partnerKeys = Array.isArray(certificate.partner_logo_paths) ? certificate.partner_logo_paths.slice(0, 6) : [];
            const [signatureImage, stampImage, tikseLogoImage, partners] = await Promise.all([
                loadAsset(certificate.signature_image_path), loadAsset(certificate.stamp_image_path),
                loadAsset(certificate.tikse_logo_path), Promise.all(partnerKeys.map((key: string) => loadAsset(key)))
            ]);
            const design = certificate.design_certificate_title ? {
                certificate_title: certificate.design_certificate_title, subtitle: certificate.subtitle,
                issuer_name: certificate.issuer_name, signer_name: certificate.signer_name,
                signer_title: certificate.signer_title, signature_text: certificate.signature_text,
                primary_color: certificate.primary_color, accent_color: certificate.accent_color,
                frame_style: certificate.frame_style
            } : null;
            const pdf = await generateCertificatePdf({
                participantName: certificate.participant_name, programName: certificate.program_title,
                category: certificate.program_category, duration: certificate.program_duration,
                completedAt: certificate.completed_at, issuedAt: certificate.issued_at,
                verificationCode: certificate.verification_code, certificateNumber: certificate.certificate_number,
                design, signatureImage, stampImage, tikseLogoImage,
                partnerLogoImages: partners.filter((item): item is Buffer => item !== null)
            });
            files.push({ name: pdf.fileName, data: pdf.buffer });
        } catch (error) {
            console.error('[certificate-zip] Certificate PDF could not be rendered:', error);
        }
    }
    if (!files.length) return new Response('No selected certificates could be rendered.', { status: 500 });
    const zip = createZip(files);
    return new Response(new Uint8Array(zip), {
        status: 200,
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="tikse-tech-certificates.zip"',
            'Cache-Control': 'private, no-store, max-age=0'
        }
    });
}
