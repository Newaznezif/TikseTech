import { NextResponse, type NextRequest } from 'next/server';

// Supabase email-confirmation and recovery links are no longer handled here.
// Better Auth email verification and recovery are enabled only after a
// transactional email provider is configured and tested.
export async function GET(request: NextRequest) {
    const destination = new URL('/forgot-password?error=unavailable', request.url);
    return NextResponse.redirect(destination);
}
