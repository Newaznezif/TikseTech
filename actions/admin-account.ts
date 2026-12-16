'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { betterAuthServer } from '@/lib/better-auth';

const accountPath = '/admin/account';

async function requireAdmin() {
  const session = await getSessionUser();
  if (!session) redirect('/admin/login');
  if (!hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) redirect('/dashboard');
  return session;
}

export async function updateAdminProfile(formData: FormData) {
  const session = await requireAdmin();
  const fullName = String(formData.get('fullName') || '').trim();
  const country = String(formData.get('country') || '').trim();
  const timezone = String(formData.get('timezone') || '').trim();
  const shortBio = String(formData.get('shortBio') || '').trim();
  const websiteValue = String(formData.get('website') || '').trim();

  if (fullName.length < 2 || fullName.length > 160) redirect(accountPath + '?error=name');
  if (country.length > 100 || timezone.length > 100 || shortBio.length > 500) redirect(accountPath + '?error=length');

  let website: string | null = null;
  if (websiteValue) {
    try {
      const parsed = new URL(websiteValue);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      website = parsed.toString();
    } catch {
      redirect(accountPath + '?error=url');
    }
  }

  const result = await getAletCloudPool().query(
    `UPDATE public.profiles SET full_name = $1, country = $2, timezone = $3,
       short_bio = $4, website = $5, updated_at = now()
     WHERE id = $6 RETURNING id`,
    [fullName, country || null, timezone || null, shortBio || null, website, session.profileId]
  );
  if (result.rowCount !== 1) redirect(accountPath + '?error=save');

  revalidatePath('/admin');
  revalidatePath(accountPath);
  redirect(accountPath + '?saved=1');
}

export async function requestAdminEmailChange(formData: FormData) {
  await requireAdmin();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    redirect(accountPath + '?error=email');
  }
  // Email changes must remain disabled until the new mail provider is configured
  // to verify the new address before updating Better Auth and profiles together.
  redirect(accountPath + '?error=email-change-unavailable');
}

export async function changeAdminPassword(formData: FormData) {
  await requireAdmin();
  const currentPassword = String(formData.get('currentPassword') || '');
  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');

  if (!currentPassword) redirect(accountPath + '?error=current-required');
  if (password.length < 10) redirect(accountPath + '?error=weak-password');
  if (password !== confirmPassword) redirect(accountPath + '?error=password-mismatch');
  if (password === currentPassword) redirect(accountPath + '?error=password-unchanged');

  try {
    await betterAuthServer.api.changePassword({
      body: { currentPassword, newPassword: password, revokeOtherSessions: true },
      headers: await headers()
    });
  } catch {
    redirect(accountPath + '?error=current-password');
  }

  revalidatePath(accountPath);
  redirect(accountPath + '?password-updated=1');
}
