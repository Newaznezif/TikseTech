'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { getSupabaseAdminClient } from '@/lib/supabase';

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

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('profiles').update({
    full_name: fullName,
    country: country || null,
    timezone: timezone || null,
    short_bio: shortBio || null,
    website,
    updated_at: new Date().toISOString()
  }).eq('id', session.profileId).select('id').maybeSingle();

  if (error || !data) {
    console.error('[admin-account] Profile update failed:', error);
    redirect(accountPath + '?error=save');
  }

  revalidatePath('/admin');
  revalidatePath(accountPath);
  redirect(accountPath + '?saved=1');
}

export async function requestAdminEmailChange(formData: FormData) {
  await requireAdmin();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    redirect(accountPath + '?error=email');
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect('/admin/login');
  if (email === (user.email || '').toLowerCase()) redirect(accountPath + '?error=email-unchanged');

  const { error } = await supabase.auth.updateUser(
    { email },
    { emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL ? process.env.NEXT_PUBLIC_SITE_URL + '/auth/callback?next=/admin/account' : undefined }
  );
  if (error) {
    console.error('[admin-account] Email change request failed:', { code: error.code, status: error.status });
    redirect(accountPath + '?error=email-update');
  }

  redirect(accountPath + '?email-pending=1');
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

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user?.email) redirect('/admin/login');

  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword
  });
  if (reauthError) redirect(accountPath + '?error=current-password');

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error('[admin-account] Password update failed:', { code: error.code, status: error.status });
    redirect(accountPath + '?error=password-update');
  }

  revalidatePath(accountPath);
  redirect(accountPath + '?password-updated=1');
}
