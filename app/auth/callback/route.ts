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
    const next = requestedNext === '/update-password' ? '/update-password' : requestedNext === '/admin/account' ? '/admin/account' : '/dashboard';
    // Never let a production auth callback redirect users to a stale localhost host.
    const origin = process.env.NODE_ENV === 'production' ? new URL(appUrl).origin : requestUrl.origin;

    if (requestUrl.searchParams.has('error') || requestUrl.searchParams.has('error_code')) {
        return NextResponse.redirect(new URL('/forgot-password?error=link-invalid', origin));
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
            return NextResponse.redirect(new URL('/forgot-password?error=link-invalid', origin));
        }

        if (error) {
            const target = next === '/update-password' ? '/forgot-password?error=link-invalid' : requestedNext === '/admin/account' ? '/admin/account?error=email-verification' : '/login?error=verification-failed';
            return NextResponse.redirect(new URL(target, origin));
        }
        if (type === 'email_change' || requestedNext === '/admin/account') {
            const { data: { user } } = await supabase.auth.getUser();
            const admin = getSupabaseAdminClient();
            if (user?.email && admin) {
                const { error: syncError } = await admin.from('profiles')
                    .update({ email: user.email, updated_at: new Date().toISOString() })
                    .eq('auth_user_id', user.id);
                if (syncError) console.error('[auth-callback] Verified email profile sync failed:', syncError);
            }
        }
        return NextResponse.redirect(new URL(next, origin));
    } catch {
        return NextResponse.redirect(new URL('/forgot-password?error=link-invalid', origin));
    }
}
