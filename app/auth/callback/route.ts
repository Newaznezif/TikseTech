import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { appUrl } from '@/lib/env';
import { getSupabaseAdminClient } from '@/lib/supabase';

export async function GET(request: Request) {
    const requestUrl = new URL(request.url);
    const code = requestUrl.searchParams.get('code');
    const tokenHash = requestUrl.searchParams.get('token_hash');
    const type = requestUrl.searchParams.get('type') as EmailOtpType | null;
    const requestedNext = requestUrl.searchParams.get('next');
    const source = requestUrl.searchParams.get('source') === 'register' ? 'register' : 'login';
    const next = requestedNext === '/update-password' ? '/update-password'
        : requestedNext === '/admin/account' ? '/admin/account'
        : '/dashboard';
    // Never allow an OAuth callback to redirect to an arbitrary external URL.
    const origin = process.env.NODE_ENV === 'production' ? new URL(appUrl).origin : requestUrl.origin;

    if (requestUrl.searchParams.has('error') || requestUrl.searchParams.has('error_code')) {
        const target = source === 'register' ? '/register?error=oauth-failed' : '/login?error=oauth-failed';
        return NextResponse.redirect(new URL(target, origin));
    }

    try {
        const supabase = await createSupabaseServerClient();
        let error = null;
        if (code) {
            const result = await supabase.auth.exchangeCodeForSession(code);
            error = result.error;
        } else if (tokenHash && type && ['recovery', 'email', 'signup', 'invite', 'magiclink', 'email_change'].includes(type)) {
            const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
            error = result.error;
        } else {
            return NextResponse.redirect(new URL('/login?error=verification-failed', origin));
        }

        if (error) {
            const target = next === '/update-password' ? '/forgot-password?error=link-invalid'
                : requestedNext === '/admin/account' ? '/admin/account?error=email-verification'
                : code ? (source === 'register' ? '/register?error=oauth-failed' : '/login?error=oauth-failed')
                : '/login?error=verification-failed';
            return NextResponse.redirect(new URL(target, origin));
        }

        const { data: { user } } = await supabase.auth.getUser();

        // OAuth and email-confirmation callbacks must leave every participant with
        // a profile row. The authenticated insert is constrained by the existing
        // profiles RLS policy to auth.uid() and role=PARTICIPANT.
        if (next === '/dashboard' && user?.id && user.email) {
            const { data: existingProfile, error: lookupError } = await supabase
                .from('profiles')
                .select('id, role, account_status')
                .eq('auth_user_id', user.id)
                .maybeSingle();

            if (lookupError) {
                console.error('[auth-callback] Profile lookup failed:', lookupError.code);
                await supabase.auth.signOut();
                return NextResponse.redirect(new URL('/login?error=profile-not-ready', origin));
            }

            let profile = existingProfile;
            if (!profile) {
                const metadata = user.user_metadata || {};
                const metadataName = typeof metadata.full_name === 'string' ? metadata.full_name.trim()
                    : typeof metadata.name === 'string' ? metadata.name.trim() : '';
                const { data: createdProfile, error: createError } = await supabase
                    .from('profiles')
                    .insert({
                        auth_user_id: user.id,
                        full_name: metadataName || user.email.split('@')[0],
                        email: user.email,
                        role: 'PARTICIPANT',
                        country: 'Ethiopia',
                        timezone: 'Africa/Addis_Ababa'
                    })
                    .select('id, role, account_status')
                    .single();

                if (createError || !createdProfile) {
                    console.error('[auth-callback] Participant profile creation failed:', createError?.code);
                    await supabase.auth.signOut();
                    return NextResponse.redirect(new URL('/login?error=profile-not-ready', origin));
                }
                profile = createdProfile;
            }

            const role = String(profile.role || '').toUpperCase();
            if (!['ADMIN', 'SUPER_ADMIN'].includes(role) && String(profile.account_status || 'ACTIVE') === 'SUSPENDED') {
                await supabase.auth.signOut();
                return NextResponse.redirect(new URL('/login?error=account-suspended', origin));
            }
            if (['ADMIN', 'SUPER_ADMIN'].includes(role)) {
                return NextResponse.redirect(new URL('/admin', origin));
            }
        }

        if (type === 'email_change' || requestedNext === '/admin/account') {
            const admin = getSupabaseAdminClient();
            if (user?.email && admin) {
                const { error: syncError } = await admin.from('profiles')
                    .update({ email: user.email, updated_at: new Date().toISOString() })
                    .eq('auth_user_id', user.id);
                if (syncError) console.error('[auth-callback] Verified email profile sync failed:', syncError);
            }
        }

        return NextResponse.redirect(new URL(next, origin));
    } catch (error) {
        // Do not log callback URLs, authorization codes, or user data.
        console.error('[auth-callback] Authentication callback failed.');
        const target = source === 'register' ? '/register?error=oauth-failed' : '/login?error=verification-failed';
        return NextResponse.redirect(new URL(target, origin));
    }
}
