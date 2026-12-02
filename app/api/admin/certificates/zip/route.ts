import { NextRequest } from 'next/server';
import { deflateRawSync } from 'node:zlib';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getSupabaseAdminClient } from '@/lib/supabase';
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
    const admin = getSupabaseAdminClient();
    if (!admin) return new Response('Certificate service is unavailable.', { status: 503 });

    let ids: string[] = [];
    try {
        const body: unknown = await request.json();
        const certificateIds: unknown[] =
            typeof body === 'object' && body !== null &&
            'certificateIds' in body && Array.isArray(body.certificateIds)
                ? body.certificateIds
                : [];
        const validIds = certificateIds.filter(
            (id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
        );
        ids = Array.from(new Set<string>(validIds)).slice(0, 500);
    } catch {
        return new Response('Invalid request body.', { status: 400 });
    }
    if (!ids.length) return new Response('Select at least one certificate.', { status: 400 });

    const { data: certificates, error } = await admin.from('certificates')
        .select('id,participant_id,program_id,certificate_number,verification_code,certificate_title,issued_at,completed_at,status')
        .in('id', ids).eq('status', 'ACTIVE');
    if (error) return new Response('Certificate records could not be loaded.', { status: 500 });
    if (!certificates?.length) return new Response('No active certificates were found.', { status: 404 });

    const files: { name: string; data: Buffer }[] = [];
    for (const certificate of certificates) {
        const [participant, program, templateResult] = await Promise.all([
            admin.from('profiles').select('full_name').eq('id', certificate.participant_id).single(),
            admin.from('programs').select('title,category,duration').eq('id', certificate.program_id).single(),
            admin.from('certificate_templates').select('certificate_title,subtitle,issuer_name,signer_name,signer_title,signature_text,primary_color,accent_color,frame_style,signature_image_path,stamp_image_path,tikse_logo_path,partner_logo_paths').eq('program_id', certificate.program_id).maybeSingle()
        ]);
        if (participant.error || program.error) continue;
        if (templateResult.error && templateResult.error.code !== '42P01') continue;
        const template = templateResult.data;
        const loadAsset = async (path?: string | null) => {
            if (!path) return null;
            const result = await admin.storage.from('certificate-assets').download(path);
            if (result.error || !result.data) throw new Error('Certificate branding asset could not be loaded.');
            return Buffer.from(await result.data.arrayBuffer());
        };
        try {
            const [signatureImage, stampImage, tikseLogoImage, partners] = await Promise.all([
                loadAsset(template?.signature_image_path), loadAsset(template?.stamp_image_path),
                loadAsset(template?.tikse_logo_path),
                Promise.all((Array.isArray(template?.partner_logo_paths) ? template.partner_logo_paths.slice(0, 6) : []).map((path: string) => loadAsset(path)))
            ]);
            const pdf = await generateCertificatePdf({
                participantName: participant.data.full_name, programName: program.data.title,
                category: program.data.category, duration: program.data.duration,
                completedAt: certificate.completed_at, issuedAt: certificate.issued_at, verificationCode: certificate.verification_code,
                certificateNumber: certificate.certificate_number, design: template || null,
                signatureImage, stampImage, tikseLogoImage,
                partnerLogoImages: partners.filter((item): item is NonNullable<typeof item> => item !== null)
            });
            files.push({ name: pdf.fileName, data: pdf.buffer });
        } catch (assetError) {
            console.error('[certificate-zip] Certificate PDF could not be rendered:', assetError);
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
