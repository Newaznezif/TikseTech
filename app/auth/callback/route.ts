import { NextResponse, type NextRequest } from 'next/server';

// Supabase OAuth callbacks are retired on the migration branch.
// Better Auth owns provider callbacks under /api/auth/callback/:provider.
export async function GET(request: NextRequest) {
    const destination = new URL('/login?error=oauth-failed', request.url);
    return NextResponse.redirect(destination);
}
