'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createUserProfile, getProfileByEmail } from '@/lib/store';
import { registerSchema } from '@/lib/validation';
import { clearSessionUser, setSessionUser } from '@/lib/session';
import { betterAuthServer } from '@/lib/better-auth';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { appUrl } from '@/lib/env';

function hasDatabaseAuth() {
    return Boolean(process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_URL && process.env.USE_LOCAL_STORE !== 'true' && process.env.NODE_ENV !== 'test');
}

export async function registerUser(formData: FormData) {
    const payload = {
        fullName: String(formData.get('fullName') || '').trim(),
        email: String(formData.get('email') || '').trim().toLowerCase(),
        password: String(formData.get('password') || '')
    };
    const parsed = registerSchema.safeParse(payload);
    if (!parsed.success) redirect('/register?error=invalid-details');

    if (hasDatabaseAuth()) {
        if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
            redirect('/register?error=registration-unavailable');
        }
        try {
            await betterAuthServer.api.signUpEmail({
                body: { name: parsed.data.fullName, email: parsed.data.email, password: parsed.data.password, callbackURL: appUrl + '/login?verified=1' },
                headers: await headers()
            });
        } catch {
            redirect('/register?error=registration-failed');
        }
        redirect('/register?success=verification-sent');
    }

    if (process.env.NODE_ENV === 'production') redirect('/register?error=server-configuration');
    const profile = await createUserProfile({
        fullName: parsed.data.fullName, email: parsed.data.email, role: 'PARTICIPANT',
        country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', skills: []
    });
    await setSessionUser({ email: profile.email, role: profile.role, profileId: profile.id, name: profile.fullName });
    redirect('/dashboard');
}

export async function loginUser(formData: FormData) {
    const email = String(formData.get('email') || '').trim().toLowerCase();
    const password = String(formData.get('password') || '');
    const adminPortal = String(formData.get('portal') || '') === 'admin';
    const loginPath = adminPortal ? '/admin/login' : '/login';
    if (!email || !password) redirect(loginPath + '?error=invalid-credentials');

    if (hasDatabaseAuth()) {
        let authUserId = '';
        try {
            const signInResult = await betterAuthServer.api.signInEmail({
                returnHeaders: true,
                body: { email, password, rememberMe: true },
                headers: await headers()
            });
            authUserId = signInResult.response.user.id;
        } catch (error) {
            console.warn('[auth] Better Auth sign-in rejected:', error instanceof Error ? error.name : 'UnknownError');
            redirect(loginPath + '?error=invalid-credentials');
        }
        if (!authUserId) redirect(loginPath + '?error=invalid-credentials');

        const result = await getAletCloudPool().query(
            `SELECT id, email, full_name, role, account_status
             FROM public.profiles WHERE auth_user_id = $1 LIMIT 1`,
            [authUserId]
        );
        const profile = result.rows[0];
        if (!profile) {
            await betterAuthServer.api.signOut({ headers: await headers() });
            redirect(loginPath + '?error=profile-not-ready');
        }
        const isAdministrator = ['ADMIN', 'SUPER_ADMIN'].includes(String(profile.role || '').toUpperCase());
        if (String(profile.account_status || 'ACTIVE').toUpperCase() === 'SUSPENDED') {
            await betterAuthServer.api.signOut({ headers: await headers() });
            redirect(loginPath + '?error=account-suspended');
        }
        if (adminPortal && !isAdministrator) {
            await betterAuthServer.api.signOut({ headers: await headers() });
            redirect('/admin/login?error=not-admin');
        }
        if (isAdministrator) redirect('/admin');
        redirect('/dashboard');
    }

    if (process.env.NODE_ENV === 'production') redirect(loginPath + '?error=server-configuration');
    const profile = await getProfileByEmail(email);
    if (!profile) redirect(loginPath + '?error=invalid-credentials');
    const isAdministrator = ['ADMIN', 'SUPER_ADMIN'].includes(String(profile.role || '').toUpperCase());
    if (adminPortal && !isAdministrator) redirect('/admin/login?error=not-admin');
    await setSessionUser({ email: profile.email, role: profile.role, profileId: profile.id, name: profile.fullName });
    if (isAdministrator) redirect('/admin');
    redirect('/dashboard');
}

export async function logoutUser() {
    if (hasDatabaseAuth()) {
        try { await betterAuthServer.api.signOut({ headers: await headers() }); } catch { /* clear dev cookie too */ }
    }
    await clearSessionUser();
    redirect('/login');
}

export async function logoutAdminUser() {
    if (hasDatabaseAuth()) {
        try { await betterAuthServer.api.signOut({ headers: await headers() }); } catch { /* clear dev cookie too */ }
    }
    await clearSessionUser();
    redirect('/admin/login');
}

/** Change a password after Better Auth re-authenticates the current account. */
export async function changePassword(formData: FormData) {
    const currentPassword = String(formData.get('currentPassword') || '');
    const password = String(formData.get('password') || '');
    const confirmPassword = String(formData.get('confirmPassword') || '');
    if (!currentPassword) redirect('/settings?error=current-password-required');
    if (password.length < 8) redirect('/settings?error=weak-password');
    if (password !== confirmPassword) redirect('/settings?error=password-mismatch');
    if (password === currentPassword) redirect('/settings?error=password-unchanged');
    if (!hasDatabaseAuth()) redirect('/settings?error=unavailable');

    try {
        await betterAuthServer.api.changePassword({
            body: { currentPassword, newPassword: password, revokeOtherSessions: true },
            headers: await headers()
        });
    } catch {
        redirect('/settings?error=current-password');
    }
    redirect('/settings?password-updated=1');
}

/** Password recovery is enabled only when transactional email delivery is configured. */
export async function requestPasswordReset(formData: FormData) {
    const email = String(formData.get('email') || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect('/forgot-password?error=invalid-email');
    if (!hasDatabaseAuth() || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !appUrl) {
        redirect('/forgot-password?error=unavailable');
    }
    try {
        await betterAuthServer.api.requestPasswordReset({
            body: { email, redirectTo: appUrl + '/update-password' },
            headers: await headers()
        });
    } catch {
        redirect('/forgot-password?error=send-failed');
    }
    redirect('/forgot-password?sent=1');
}

export async function updateRecoveredPassword(formData: FormData) {
    const password = String(formData.get('password') || '');
    const confirmPassword = String(formData.get('confirmPassword') || '');
    if (password.length < 8) redirect('/update-password?error=weak-password');
    if (password !== confirmPassword) redirect('/update-password?error=password-mismatch');
    const token = String(formData.get('token') || '').trim();
    if (!token || !hasDatabaseAuth()) redirect('/update-password?error=link-invalid');
    try {
        await betterAuthServer.api.resetPassword({
            body: { newPassword: password, token },
            headers: await headers()
        });
    } catch {
        redirect('/update-password?error=link-invalid');
    }
    redirect('/login?password-reset=1');
}

/** Start an OAuth flow only for a provider configured on the server. */
export async function startOAuth(formData: FormData) {
    const provider = String(formData.get('provider') || '');
    const providerName: 'google' = 'google';
    const source = String(formData.get('source') || '') === 'register' ? 'register' : 'login';
    if (provider !== 'google' || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !hasDatabaseAuth() || !appUrl) {
        redirect('/' + source + '?error=oauth-unavailable');
    }

    try {
        const result = await betterAuthServer.api.signInSocial({
            body: {
                provider: providerName,
                callbackURL: '/auth/complete',
                errorCallbackURL: '/' + source + '?error=oauth-failed',
                newUserCallbackURL: '/auth/complete'
            },
            headers: await headers()
        });
        if (!result?.url) redirect('/' + source + '?error=oauth-unavailable');
        redirect(result.url);
    } catch (error) {
        if (error && typeof error === 'object' && 'digest' in error &&
            typeof (error as { digest?: unknown }).digest === 'string' &&
            (error as { digest: string }).digest.startsWith('NEXT_REDIRECT')) throw error;
        redirect('/' + source + '?error=oauth-failed');
    }
}
