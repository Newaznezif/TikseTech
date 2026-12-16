'use server';

import { redirect } from 'next/navigation';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';

const skillOptions = [
  'Programming', 'Web Development', 'Mobile Development', 'Cybersecurity',
  'Networking', 'Artificial Intelligence', 'Data Analysis', 'Cloud Computing',
  'DevOps', 'UI/UX Design', 'Graphic Design', 'Project Management',
  'Research', 'Communication', 'Digital Marketing'
];

export async function saveParticipantAdminAction(formData: FormData) {
  const session = await getSessionUser();
  if (!session || !hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) {
    throw new Error('Administrator access is required to manage participant accounts.');
  }

  const participantId = String(formData.get('participantId') || '').trim();
  const fullName = String(formData.get('fullName') || '').trim().slice(0, 160);
  const country = String(formData.get('country') || '').trim().slice(0, 100);
  const timezone = String(formData.get('timezone') || '').trim().slice(0, 100);
  const education = String(formData.get('education') || '').trim().slice(0, 160);
  const experience = String(formData.get('experience') || '').trim().slice(0, 100);
  const participantNumber = String(formData.get('participantNumber') || '').trim().toUpperCase().slice(0, 40);
  const accountStatus = String(formData.get('accountStatus') || 'ACTIVE');
  const skills = formData.getAll('skills').map(value => String(value)).filter(value => skillOptions.includes(value));

  if (!participantId || fullName.length < 2 || !/^TT-P-[A-Z0-9-]{4,32}$/.test(participantNumber)) {
    throw new Error('Provide a valid participant name and ID (format: TT-P-XXXXXXXX).');
  }
  if (!['ACTIVE', 'SUSPENDED'].includes(accountStatus)) throw new Error('Invalid account status.');

  const client = await getAletCloudPool().connect();
  try {
    await client.query('BEGIN');
    const beforeResult = await client.query(
      `SELECT id, auth_user_id, role, participant_number, account_status
       FROM public.profiles WHERE id = $1 FOR UPDATE`,
      [participantId]
    );
    const before = beforeResult.rows[0];
    if (!before || before.role !== 'PARTICIPANT') throw new Error('The participant record could not be found or is not editable.');

    await client.query(
      `UPDATE public.profiles SET full_name = $1, country = $2, timezone = $3,
          education = $4, experience = $5, skills = $6::jsonb,
          participant_number = $7, account_status = $8, updated_at = now()
       WHERE id = $9 AND role = 'PARTICIPANT'`,
      [fullName, country || null, timezone || null, education || null, experience || null,
        JSON.stringify(skills), participantNumber, accountStatus, participantId]
    );

    // Revoke every active Better Auth session on suspension. The authoritative
    // account_status check in getSessionUser remains the second enforcement layer.
    if (accountStatus === 'SUSPENDED' && before.auth_user_id) {
      await client.query('DELETE FROM public."session" WHERE "userId" = $1', [before.auth_user_id]);
    }

    await client.query(
      `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
       VALUES ($1, 'PARTICIPANT_ACCOUNT_UPDATED', 'profiles', $2, $3::jsonb)`,
      [session.profileId, participantId, JSON.stringify({
        participant_number_before: before.participant_number,
        participant_number_after: participantNumber,
        account_status: accountStatus
      })]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error && typeof error === 'object' && 'code' in error && (error as {code?:string}).code === '23505') {
      throw new Error('That participant ID is already assigned to another account.');
    }
    throw error;
  } finally {
    client.release();
  }

  redirect('/admin/participants/' + participantId + '?updated=1');
}
