import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
    // Forward the pathname explicitly to the App Router root layout.
    // This lets the root layout suppress the public participant header/footer
    // on every /admin route, including nested manager workspace pages.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-pathname', request.nextUrl.pathname);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !key || process.env.USE_LOCAL_STORE === 'true') {
        return NextResponse.next({ request: { headers: requestHeaders } });
    }

    let response = NextResponse.next({ request: { headers: requestHeaders } });

    try {
        const supabase = createServerClient(url, key, {
            cookies: {
                getAll: () => request.cookies.getAll(),
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
                    response = NextResponse.next({ request: { headers: requestHeaders } });
                    cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
                }
            }
        });

        // Middleware refreshes the Supabase session, but it must never take the
        // entire application offline when Auth is temporarily unavailable or
        // the hosting environment has an invalid Supabase configuration.
        // Protected pages and server actions still perform their own authorization checks.
        await supabase.auth.getUser();
    } catch (error) {
        console.error('[middleware] Supabase session refresh failed:', {
            name: error instanceof Error ? error.name : 'UnknownError'
        });
    }

    return response;
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']
};
