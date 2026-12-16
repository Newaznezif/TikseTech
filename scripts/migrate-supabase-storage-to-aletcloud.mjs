import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import {
  S3Client, PutObjectCommand, HeadObjectCommand
} from '@aws-sdk/client-s3';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const targetUrl = process.env.DATABASE_URL;
const bucket = process.env.S3_BUCKET;
const endpoint = process.env.AWS_ENDPOINT_URL;
const region = process.env.AWS_REGION;
const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
const applyFlag = process.argv.includes('--apply');
const confirmation = 'MIGRATE_TIKSE_TECH_PRIVATE_STORAGE_TO_ALETCLOUD';
const sourceBuckets = ['assignment-submissions', 'certificate-assets', 'challenge-pdfs'];

function requireConfig() {
  const missing = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!targetUrl) missing.push('DATABASE_URL');
  if (!bucket) missing.push('S3_BUCKET');
  if (!endpoint) missing.push('AWS_ENDPOINT_URL');
  if (!region) missing.push('AWS_REGION');
  if (!accessKeyId) missing.push('AWS_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('AWS_SECRET_ACCESS_KEY');
  if (missing.length) throw new Error('Missing private environment variables: ' + missing.join(', '));
  if (applyFlag && process.env.MIGRATION_CONFIRMATION !== confirmation) {
    throw new Error('For a write run, set MIGRATION_CONFIRMATION=' + confirmation + ' in the private environment.');
  }
}

async function listAllFiles(client, bucketName, folder = '') {
  const found = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client.storage.from(bucketName).list(folder, {
      limit: 100, offset, sortBy: { column: 'name', order: 'asc' }
    });
    if (error) throw new Error('Could not list private source bucket ' + bucketName + ': ' + error.message);
    const items = data || [];
    for (const item of items) {
      const fullPath = folder ? folder + '/' + item.name : item.name;
      if (item.id === null && item.metadata === null) {
        found.push(...await listAllFiles(client, bucketName, fullPath));
      } else {
        found.push({ path: fullPath, metadata: item.metadata || {} });
      }
    }
    if (items.length < 100) break;
    offset += items.length;
  }
  return found;
}

function contentType(path, metadata) {
  if (metadata.mimetype) return metadata.mimetype;
  if (path.toLowerCase().endsWith('.pdf')) return 'application/pdf';
  if (path.toLowerCase().endsWith('.png')) return 'image/png';
  if (path.toLowerCase().endsWith('.jpg') || path.toLowerCase().endsWith('.jpeg')) return 'image/jpeg';
  if (path.toLowerCase().endsWith('.webp')) return 'image/webp';
  if (path.toLowerCase().endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (path.toLowerCase().endsWith('.zip')) return 'application/zip';
  return 'application/octet-stream';
}

async function main() {
  requireConfig();
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const target = new Pool({
    connectionString: targetUrl, max: 2,
    ssl: process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: true, ...(process.env.DATABASE_SSL_CA ? { ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n') } : {}) }
      : false
  });
  const s3 = new S3Client({
    endpoint, region, forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey }
  });

  const summary = {};
  try {
    await target.query('SELECT 1');
    for (const bucketName of sourceBuckets) {
      const files = await listAllFiles(supabase, bucketName);
      summary[bucketName] = { discovered: files.length, uploaded: 0, alreadyPresent: 0 };
      for (const file of files) {
        const key = bucketName + '/' + file.path;
        const { data, error } = await supabase.storage.from(bucketName).download(file.path);
        if (error || !data) throw new Error('Could not download ' + bucketName + '/' + file.path + ': ' + (error?.message || 'No file data'));
        const bytes = Buffer.from(await data.arrayBuffer());
        if (applyFlag) {
          let exists = false;
          try {
            await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
            exists = true;
          } catch (error) {
            const status = error && typeof error === 'object' && '$metadata' in error
              ? error.$metadata?.httpStatusCode : undefined;
            if (status !== 404) throw error;
          }
          if (exists) {
            summary[bucketName].alreadyPresent++;
          } else {
            await s3.send(new PutObjectCommand({
              Bucket: bucket, Key: key, Body: bytes, ContentType: contentType(file.path, file.metadata)
            }));
            summary[bucketName].uploaded++;
          }
        }
      }
    }

    if (!applyFlag) {
      console.log('DRY RUN: source objects were listed and downloaded for validation; no target objects or database paths were changed.');
      console.log(JSON.stringify(summary, null, 2));
      console.log('Run with --apply and the explicit MIGRATION_CONFIRMATION value after database migration and bucket verification.');
      return;
    }

    // Confirm every database-referenced object exists in the target before changing
    // any object paths. The upload phase above is idempotent and can be retried.
    const referenced = [];
    const challengeRows = await target.query('SELECT file_path FROM public.challenge_documents');
    const submissionRows = await target.query('SELECT file_path FROM public.assignment_submissions');
    const templateRows = await target.query('SELECT id,signature_image_path,stamp_image_path,tikse_logo_path,partner_logo_paths FROM public.certificate_templates');
    for (const row of challengeRows.rows) if (row.file_path) referenced.push(['challenge-pdfs', row.file_path]);
    for (const row of submissionRows.rows) if (row.file_path) referenced.push(['assignment-submissions', row.file_path]);
    for (const row of templateRows.rows) {
      for (const value of [row.signature_image_path, row.stamp_image_path, row.tikse_logo_path]) {
        if (value) referenced.push(['certificate-assets', value]);
      }
      for (const value of (Array.isArray(row.partner_logo_paths) ? row.partner_logo_paths : [])) {
        if (value) referenced.push(['certificate-assets', value]);
      }
    }

    for (const [bucketName, oldPath] of referenced) {
      const key = oldPath.startsWith(bucketName + '/') ? oldPath : bucketName + '/' + oldPath;
      try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      } catch {
        throw new Error('Target storage verification failed for a referenced object in ' + bucketName + '. No database paths were changed.');
      }
    }

    const client = await target.connect();
    try {
      await client.query('BEGIN');
      for (const row of challengeRows.rows) {
        if (row.file_path && !row.file_path.startsWith('challenge-pdfs/')) {
          await client.query('UPDATE public.challenge_documents SET file_path = $1 WHERE file_path = $2',
            ['challenge-pdfs/' + row.file_path, row.file_path]);
        }
      }
      for (const row of submissionRows.rows) {
        if (row.file_path && !row.file_path.startsWith('assignment-submissions/')) {
          await client.query('UPDATE public.assignment_submissions SET file_path = $1 WHERE file_path = $2',
            ['assignment-submissions/' + row.file_path, row.file_path]);
        }
      }
      for (const row of templateRows.rows) {
        const prefix = value => value && !value.startsWith('certificate-assets/') ? 'certificate-assets/' + value : value;
        const partners = Array.isArray(row.partner_logo_paths) ? row.partner_logo_paths.map(prefix) : [];
        await client.query(
          `UPDATE public.certificate_templates
           SET signature_image_path = $1, stamp_image_path = $2, tikse_logo_path = $3,
               partner_logo_paths = $4::jsonb, updated_at = now()
           WHERE id = $5`,
          [prefix(row.signature_image_path), prefix(row.stamp_image_path), prefix(row.tikse_logo_path),
            JSON.stringify(partners), row.id]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    console.log('PRIVATE STORAGE MIGRATION COMPLETE. Object paths now point to the private AletCloud S3 bucket.');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await target.end();
    s3.destroy();
  }
}

main().catch(error => {
  console.error('Storage migration stopped:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
