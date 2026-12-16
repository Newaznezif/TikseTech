import Link from 'next/link';
import { redirect } from 'next/navigation';
import { changeAdminPassword, requestAdminEmailChange, updateAdminProfile } from '@/actions/admin-account';
import { getSessionUser, hasRequiredRole } from '@/lib/session';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { SectionLoadState } from '@/components/section-load-state';

export const metadata = { title: 'Admin profile & security | TIKSE TECH' };

const messages: Record<string, { type: 'success' | 'error'; text: string }> = {
  'saved': { type: 'success', text: 'Administrator profile updated successfully.' },
  'email-pending': { type: 'success', text: 'A confirmation link has been sent to the new email address. Your sign-in email changes only after confirmation.' },
  'email-change-unavailable': { type: 'error', text: 'Email changes are temporarily unavailable until verified email delivery is configured. Your current sign-in email has not changed.' },
  'email-change-failed': { type: 'error', text: 'We could not send the email verification link. Your current sign-in email has not changed.' },
  'password-updated': { type: 'success', text: 'Administrator password updated successfully.' },
  'name': { type: 'error', text: 'Enter a full name between 2 and 160 characters.' },
  'length': { type: 'error', text: 'One or more profile fields exceed the allowed length.' },
  'url': { type: 'error', text: 'Enter a valid HTTP or HTTPS website URL.' },
  'save': { type: 'error', text: 'Profile changes could not be saved. Check permissions and try again.' },
  'email': { type: 'error', text: 'Enter a valid email address.' },
  'email-unchanged': { type: 'error', text: 'The new email address is the same as your current address.' },
  'email-update': { type: 'error', text: 'The email change could not be started. The address may already be in use, or email delivery may be unavailable.' },
  'email-verification': { type: 'error', text: 'The email confirmation link could not be verified. Request a new email change and use the latest confirmation message.' },
  'current-required': { type: 'error', text: 'Enter your current password to confirm this change.' },
  'current-password': { type: 'error', text: 'The current password is incorrect.' },
  'weak-password': { type: 'error', text: 'Use a new password with at least 10 characters.' },
  'password-mismatch': { type: 'error', text: 'The new password entries do not match.' },
  'password-unchanged': { type: 'error', text: 'Choose a password different from your current password.' },
  'password-update': { type: 'error', text: 'The password could not be updated. Try again.' }
};

export default async function AdminAccountPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getSessionUser();
  if (!session) redirect('/admin/login');
  if (!hasRequiredRole(session, ['ADMIN', 'SUPER_ADMIN'])) redirect('/dashboard');

  const params = searchParams ? await searchParams : {};
  let profile: any = null;
  try {
    const { rows } = await getAletCloudPool().query(
      `SELECT full_name,email,country,timezone,short_bio,website,created_at,updated_at
       FROM public.profiles WHERE id = $1 LIMIT 1`,
      [session.profileId]
    );
    profile = rows[0] || null;
  } catch (error) {
    console.error('[admin-account] PostgreSQL profile query failed:', error);
  }

  if (!profile) {
    return <main className="container-shell py-10"><SectionLoadState title="Administrator profile is unavailable" message="Your admin workspace is still protected. Profile details could not be loaded, and no changes have been made." href="/admin/account" linkLabel="Reload account settings" /></main>;
  }

  const authEmail = profile.email || session.email;
  const messageKey = typeof params.error === 'string' ? params.error : typeof params.saved === 'string' ? 'saved' : typeof params['email-pending'] === 'string' ? 'email-pending' : typeof params['password-updated'] === 'string' ? 'password-updated' : '';
  const notice = messages[messageKey];

  return <main className="container-shell py-8 sm:py-10">
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Administrator account</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Profile & security</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Manage your administrator identity, contact email, and sign-in security.</p>
        </div>
        <Link href="/admin" className="text-sm font-semibold text-blue-700 hover:underline">← Back to overview</Link>
      </div>

      {notice ? <p role={notice.type === 'error' ? 'alert' : 'status'} className={`mb-6 rounded-xl border p-4 text-sm font-semibold ${notice.type === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{notice.text}</p> : null}

      <section className="mb-6 overflow-hidden rounded-2xl bg-[#0a1628] p-6 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-300 text-xl font-black text-slate-950">{(profile.full_name || session.name || 'A').trim().charAt(0).toUpperCase()}</div>
            <div><h2 className="text-xl font-black">{profile.full_name || session.name || 'Administrator'}</h2><p className="mt-1 text-sm text-slate-300">{authEmail}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-200">Authorized</span>
            <span className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200">{session.role.replaceAll('_', ' ')}</span>
            <Link href="/" className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">Public site ↗</Link>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="surface-panel p-6 sm:p-7">
          <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Personal details</p><h2 className="mt-1 text-xl font-black text-slate-950">Administrator profile</h2><p className="mt-2 text-sm text-slate-600">Update the name and profile information displayed across the admin workspace.</p></div>
          <form action={updateAdminProfile} className="space-y-4">
            <div><label htmlFor="admin-full-name" className="mb-2 block text-sm font-semibold text-slate-700">Full name</label><input id="admin-full-name" name="fullName" defaultValue={profile.full_name || ''} required minLength={2} maxLength={160} className="field-control" /></div>
            <div><label htmlFor="admin-country" className="mb-2 block text-sm font-semibold text-slate-700">Country / location</label><input id="admin-country" name="country" defaultValue={profile.country || ''} maxLength={100} className="field-control" placeholder="Ethiopia" /></div>
            <div><label htmlFor="admin-timezone" className="mb-2 block text-sm font-semibold text-slate-700">Time zone</label><input id="admin-timezone" name="timezone" defaultValue={profile.timezone || ''} maxLength={100} className="field-control" placeholder="Africa/Addis_Ababa" /></div>
            <div><label htmlFor="admin-website" className="mb-2 block text-sm font-semibold text-slate-700">Website / portfolio</label><input id="admin-website" name="website" type="url" defaultValue={profile.website || ''} className="field-control" placeholder="https://example.com" /></div>
            <div><label htmlFor="admin-bio" className="mb-2 block text-sm font-semibold text-slate-700">About / profile description</label><textarea id="admin-bio" name="shortBio" defaultValue={profile.short_bio || ''} rows={4} maxLength={500} className="field-control resize-y" placeholder="A short professional introduction." /></div>
            <button type="submit" className="min-h-11 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-700">Save profile changes</button>
          </form>
        </section>

        <div className="space-y-6">
          <section className="surface-panel p-6 sm:p-7">
            <div className="mb-5"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Contact & sign-in</p><h2 className="mt-1 text-xl font-black text-slate-950">Email address</h2><p className="mt-2 text-sm leading-6 text-slate-600">Your email is also your sign-in identity. A confirmation link is required before the new address takes effect.</p></div>
            <form action={requestAdminEmailChange} className="space-y-4">
              <div><label htmlFor="current-admin-email" className="mb-2 block text-sm font-semibold text-slate-700">Current email</label><input id="current-admin-email" value={authEmail} readOnly className="field-control bg-slate-50 text-slate-500" /></div>
              <div><label htmlFor="new-admin-email" className="mb-2 block text-sm font-semibold text-slate-700">New email address</label><input id="new-admin-email" name="email" type="email" required maxLength={254} autoComplete="email" className="field-control" placeholder="name@example.com" /></div>
              <button type="submit" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:border-blue-500 hover:text-blue-700">Send email confirmation</button>
            </form>
          </section>

          <section className="surface-panel p-6 sm:p-7">
            <div className="mb-5"><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Account protection</p><h2 className="mt-1 text-xl font-black text-slate-950">Change password</h2><p className="mt-2 text-sm leading-6 text-slate-600">Confirm your current password. Use at least 10 characters for the new password.</p></div>
            <form action={changeAdminPassword} className="space-y-4">
              <div><label htmlFor="admin-current-password" className="mb-2 block text-sm font-semibold text-slate-700">Current password</label><input id="admin-current-password" name="currentPassword" type="password" autoComplete="current-password" required className="field-control" /></div>
              <div><label htmlFor="admin-new-password" className="mb-2 block text-sm font-semibold text-slate-700">New password</label><input id="admin-new-password" name="password" type="password" autoComplete="new-password" minLength={10} required className="field-control" /></div>
              <div><label htmlFor="admin-confirm-password" className="mb-2 block text-sm font-semibold text-slate-700">Confirm new password</label><input id="admin-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required className="field-control" /></div>
              <button type="submit" className="min-h-11 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-700">Update password</button>
            </form>
          </section>
        </div>
      </div>
      <p className="mt-6 text-xs leading-5 text-slate-500">Administrator permissions and role are managed separately. This page cannot grant, remove, or elevate administrator access.</p>
    </div>
  </main>;
}
