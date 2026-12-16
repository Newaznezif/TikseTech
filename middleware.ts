import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
    // Keep the pathname available to the root layout. Authentication and role
    // checks happen server-side through Better Auth on every protected action.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-pathname', request.nextUrl.pathname);
    return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']
};
