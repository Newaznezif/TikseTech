import 'server-only';

import { randomUUID } from 'node:crypto';
import {
    S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand,
    HeadObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let client: S3Client | undefined;

function storageConfig() {
    const endpoint = process.env.AWS_ENDPOINT_URL;
    const region = process.env.AWS_REGION;
    const bucket = process.env.S3_BUCKET;
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
        throw new Error('AletCloud Object Storage is not connected. Configure AWS_ENDPOINT_URL, AWS_REGION, S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.');
    }
    return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

function getClient() {
    if (!client) {
        const config = storageConfig();
        client = new S3Client({
            endpoint: config.endpoint,
            region: config.region,
            forcePathStyle: true,
            credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }
        });
    }
    return client;
}

export function createObjectKey(prefix: 'challenge-pdfs' | 'assignment-submissions' | 'certificate-assets', path: string) {
    const clean = path.split('/').filter(Boolean).map(part => part.replace(/[^a-zA-Z0-9._-]/g, '-')).join('/');
    return prefix + '/' + clean;
}

export function createAssetObjectKey(programId: string, kind: string, extension: string) {
    return createObjectKey('certificate-assets', programId + '/' + kind + '-' + randomUUID() + '.' + extension);
}

export async function uploadPrivateObject(key: string, body: Buffer, contentType: string) {
    const config = storageConfig();
    await getClient().send(new PutObjectCommand({
        Bucket: config.bucket, Key: key, Body: body, ContentType: contentType
    }));
}

export async function downloadPrivateObject(key: string) {
    const config = storageConfig();
    const result = await getClient().send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
    if (!result.Body) throw new Error('The requested private object has no response body.');
    return Buffer.from(await result.Body.transformToByteArray());
}

export async function deletePrivateObject(key: string) {
    const config = storageConfig();
    await getClient().send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}

export async function getPrivateObjectUrl(key: string, expiresIn = 300) {
    const config = storageConfig();
    return getSignedUrl(getClient(), new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn });
}

export async function privateObjectExists(key: string) {
    const config = storageConfig();
    try {
        await getClient().send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
        return true;
    } catch (error) {
        if (error && typeof error === 'object' && '$metadata' in error &&
            (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return false;
        throw error;
    }
}
