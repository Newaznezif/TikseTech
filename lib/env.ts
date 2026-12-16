export function getRequiredEnv(name: string) {
    const value = process.env[name];
    if (!value) {
        return undefined;
    }
    return value;
}

// Prefer the configured Better Auth deployment origin for isolated migration/staging.
// Production remains on the current AletCloud URL unless explicitly overridden.
const productionAppUrl = 'https://tikse-tech.app.aletcloud.com';

// Localhost is permitted only in development/test. On deployments, the new
// Better Auth origin takes precedence, then the public app URL, then production.
export const appUrl = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
    ? (process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://localhost:3000')
    : (process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || productionAppUrl).replace(/\/+$/, '');
