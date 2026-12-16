import 'server-only';

import { Pool } from 'pg';

declare global {
    // Reuse one small pool across Next.js hot reloads and server invocations.
    // eslint-disable-next-line no-var
    var tikseAletCloudPool: Pool | undefined;
}

export function getAletCloudPool(): Pool {
    if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL is required for the AletCloud PostgreSQL runtime.');
    }

    if (!globalThis.tikseAletCloudPool) {
        const ca = process.env.DATABASE_SSL_CA?.replace(/\\n/g, '\n');
        globalThis.tikseAletCloudPool = new Pool({
            connectionString: process.env.DATABASE_URL,
            max: 3,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 5_000,
            allowExitOnIdle: false,
            ssl: process.env.NODE_ENV === 'production'
                ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) }
                : false
        });
    }

    return globalThis.tikseAletCloudPool;
}
