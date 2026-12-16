import 'server-only';

import { Pool } from 'pg';

declare global {
    // eslint-disable-next-line no-var
    var tikseAletCloudPool: Pool | undefined;
}

export function getAletCloudPool(): Pool {
    if (!globalThis.tikseAletCloudPool) {
        const ca = process.env.DATABASE_SSL_CA?.replace(/\\n/g, '\n');
        globalThis.tikseAletCloudPool = new Pool({
            ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
            max: 3,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 5_000,
            allowExitOnIdle: false,
            ...(process.env.NODE_ENV === 'production'
                ? { ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } }
                : {})
        });
    }
    return globalThis.tikseAletCloudPool;
}
