export function getRequiredEnv(name: string) {
    const value = process.env[name];
    if (!value) {
        return undefined;
    }
    return value;
}

// The production origin is fixed to the active AletCloud deployment.
// A stale Vercel environment variable can never override participant links.
const productionAppUrl = 'https://tikse-tech.app.aletcloud.com';

// Localhost is permitted only when Next.js is explicitly running in development.
// Any deployment or non-development runtime defaults to the production origin,
// even if NODE_ENV is unexpectedly unset by the hosting platform.
export const appUrl = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
    ? (process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://localhost:3000')
    : productionAppUrl;
