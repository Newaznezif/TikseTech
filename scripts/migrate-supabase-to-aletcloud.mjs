import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

const sourceUrl = process.env.SUPABASE_DB_URL;
const targetUrl = process.env.DATABASE_URL;
const applyFlag = process.argv.includes('--apply');
const expectedConfirmation = 'MIGRATE_TIKSE_TECH_DATA_TO_ALETCLOUD';
const tables = [
  'program_categories',
  'programs',
  'profiles',
  'cohorts',
  'applications',
  'enrollments',
  'completion_records',
  'certificate_templates',
  'certificates',
  'announcements',
  'admin_notes',
  'audit_logs',
  'challenge_documents',
  'assignment_submissions',
  'notifications'
];

function quoteIdentifier(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function assertEnv() {
  if (!sourceUrl || !targetUrl) {
    throw new Error('Set SUPABASE_DB_URL and DATABASE_URL in the private AletCloud runtime environment. Never put either value in source control.');
  }
  if (applyFlag && process.env.MIGRATION_CONFIRMATION !== expectedConfirmation) {
    throw new Error('For a write run, set MIGRATION_CONFIRMATION=' + expectedConfirmation + ' in the private environment.');
  }
}

async function applySchema(target) {
  const root = process.cwd();
  for (const file of ['001_application_schema.sql', '002_better_auth_schema.sql']) {
    const sql = await readFile(path.join(root, 'database', 'aletcloud', file), 'utf8');
    await target.query(sql);
    console.log('Applied schema file:', file);
  }
}

async function assertTargetEmpty(target) {
  const names = [...tables, 'user', 'session', 'account', 'verification'];
  for (const name of names) {
    const table = name === 'user' || name === 'session' || name === 'account' || name === 'verification'
      ? 'public.' + quoteIdentifier(name)
      : 'public.' + quoteIdentifier(name);
    const { rows } = await target.query('SELECT count(*)::int AS count FROM ' + table);
    if (rows[0].count !== 0) {
      throw new Error('Target table public.' + name + ' is not empty. Migration stopped without importing data.');
    }
  }
}

async function copyPublicTables(source, target) {
  const counts = {};
  for (const table of tables) {
    const { rows } = await source.query('SELECT * FROM public.' + quoteIdentifier(table));
    const targetColumns = await target.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position',
      ['public', table]
    );
    const available = new Set(targetColumns.rows.map(row => row.column_name));
    const columns = rows.length ? Object.keys(rows[0]).filter(column => available.has(column)) : [];
    if (rows.length && !columns.length) throw new Error('No compatible columns found for public.' + table);

    for (const row of rows) {
      const placeholders = columns.map((_, index) => '$' + (index + 1)).join(',');
      const columnSql = columns.map(quoteIdentifier).join(',');
      const values = columns.map(column => row[column]);
      await target.query(
        'INSERT INTO public.' + quoteIdentifier(table) + ' (' + columnSql + ') VALUES (' + placeholders + ') ON CONFLICT DO NOTHING',
        values
      );
    }
    const verify = await target.query('SELECT count(*)::int AS count FROM public.' + quoteIdentifier(table));
    if (verify.rows[0].count !== rows.length) {
      throw new Error('Row-count mismatch for public.' + table + ': source=' + rows.length + ', target=' + verify.rows[0].count);
    }
    counts[table] = rows.length;
    console.log('Copied public.' + table + ':', rows.length);
  }
  return counts;
}

async function copyAuthUsers(source, target) {
  const { rows: users } = await source.query(
    `SELECT id,email,encrypted_password,email_confirmed_at,raw_user_meta_data,created_at,updated_at
     FROM auth.users ORDER BY created_at`
  );
  const { rows: identities } = await source.query(
    `SELECT id,user_id,provider,provider_id,identity_data,created_at,updated_at
     FROM auth.identities WHERE provider = 'google'`
  );
  const { rows: profiles } = await source.query(
    'SELECT auth_user_id::text AS auth_user_id, full_name, profile_photo FROM public.profiles WHERE auth_user_id IS NOT NULL'
  );
  const profileByAuthId = new Map(profiles.map(profile => [profile.auth_user_id, profile]));

  let credentialAccounts = 0;
  let googleAccounts = 0;
  for (const user of users) {
    if (!user.email) throw new Error('An auth.users row has no email; manual review is required before migration.');
    const id = String(user.id);
    const profile = profileByAuthId.get(id);
    const metadata = user.raw_user_meta_data || {};
    const name = profile?.full_name || metadata.full_name || metadata.name || String(user.email).split('@')[0];
    const image = profile?.profile_photo || metadata.avatar_url || metadata.picture || null;
    await target.query(
      `INSERT INTO public."user" ("id","name","email","emailVerified","image","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, String(name), String(user.email).toLowerCase(), Boolean(user.email_confirmed_at), image,
        user.created_at || new Date(), user.updated_at || user.created_at || new Date()]
    );

    if (user.encrypted_password) {
      if (!/^\$2[aby]\$/.test(user.encrypted_password)) {
        throw new Error('A user has a password hash format other than bcrypt. Password-preserving migration stopped.');
      }
      await target.query(
        `INSERT INTO public."account"
         ("id","userId","accountId","providerId","password","createdAt","updatedAt")
         VALUES ($1,$2,$2,'credential',$3,$4,$5)`,
        [randomUUID(), id, user.encrypted_password, user.created_at || new Date(), user.updated_at || user.created_at || new Date()]
      );
      credentialAccounts++;
    }
  }

  for (const identity of identities) {
    const accountId = identity.provider_id || identity.identity_data?.sub;
    if (!accountId) throw new Error('A Google identity is missing its provider subject; manual review is required.');
    await target.query(
      `INSERT INTO public."account"
       ("id","userId","accountId","providerId","createdAt","updatedAt")
       VALUES ($1,$2,$3,'google',$4,$5)`,
      [randomUUID(), String(identity.user_id), String(accountId), identity.created_at || new Date(), identity.updated_at || identity.created_at || new Date()]
    );
    googleAccounts++;
  }

  const targetUsers = await target.query('SELECT count(*)::int AS count FROM public."user"');
  const targetCredential = await target.query('SELECT count(*)::int AS count FROM public."account" WHERE "providerId" = $1', ['credential']);
  const targetGoogle = await target.query('SELECT count(*)::int AS count FROM public."account" WHERE "providerId" = $1', ['google']);
  if (targetUsers.rows[0].count !== users.length ||
      targetCredential.rows[0].count !== credentialAccounts ||
      targetGoogle.rows[0].count !== googleAccounts) {
    throw new Error('Authentication row-count verification failed.');
  }
  const usersWithoutLoginMethod = await target.query(
    `SELECT count(*)::int AS count FROM public."user" u
     WHERE NOT EXISTS (SELECT 1 FROM public."account" a WHERE a."userId" = u."id")`
  );
  if (usersWithoutLoginMethod.rows[0].count !== 0) {
    throw new Error('At least one imported authentication user has no credential or Google identity.');
  }
  console.log('Auth users:', users.length, '| bcrypt credentials:', credentialAccounts, '| Google identities:', googleAccounts);
  return { users: users.length, credentialAccounts, googleAccounts };
}

async function main() {
  assertEnv();
  const source = new Pool({ connectionString: sourceUrl, max: 2, ssl: { rejectUnauthorized: true } });
  const target = new Pool({
    connectionString: targetUrl,
    max: 2,
    ssl: process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: true, ...(process.env.DATABASE_SSL_CA ? { ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n') } : {}) }
      : false
  });

  try {
    await source.query('SELECT 1');
    await target.query('SELECT 1');
    if (!applyFlag) {
      console.log('DRY RUN: source and target database connections are healthy. No data was changed.');
      console.log('Run with --apply and the explicit MIGRATION_CONFIRMATION value only after backup and cutover approval.');
      return;
    }

    await applySchema(target);
    await assertTargetEmpty(target);
    const client = await target.connect();
    try {
      await client.query('BEGIN');
      await client.query('ALTER TABLE public.certificates DISABLE TRIGGER certificates_notify_issued');
      // Create auth identities first so the profiles.auth_user_id foreign key
      // is satisfied when the public profile rows are imported.
      await copyAuthUsers(source, client);
      await copyPublicTables(source, client);
      const orphanProfiles = await client.query(
        `SELECT count(*)::int AS count FROM public.profiles p
         LEFT JOIN public."user" u ON u."id" = p.auth_user_id
         WHERE p.auth_user_id IS NOT NULL AND u."id" IS NULL`
      );
      if (orphanProfiles.rows[0].count !== 0) throw new Error('Some profiles do not map to an imported authentication identity.');
      await client.query('ALTER TABLE public.certificates ENABLE TRIGGER certificates_notify_issued');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    console.log('DATA MIGRATION COMPLETE. Supabase remains unchanged. Verify the printed row counts and perform application smoke tests before any production cutover.');
  } finally {
    await Promise.all([source.end(), target.end()]);
  }
}

main().catch(error => {
  console.error('Migration stopped:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
