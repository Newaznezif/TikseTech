import 'server-only';

import { betterAuth } from 'better-auth';
import bcrypt from 'bcryptjs';
import { getAletCloudPool } from '@/lib/aletcloud-db';

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

export const betterAuthServer = betterAuth({
    appName: 'TIKSE TECH',
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: getAletCloudPool(),
    advanced: {
        database: {
            generateId: 'uuid'
        }
    },
    emailAndPassword: {
        enabled: true,
        // Registration stays disabled until a verified transactional email
        // provider is configured for verification and recovery messages.
        disableSignUp: true,
        requireEmailVerification: true,
        minPasswordLength: 8,
        maxPasswordLength: 128,
        password: {
            hash: (password) => bcrypt.hash(password, 10),
            verify: ({ hash, password }) => bcrypt.compare(password, hash)
        }
    },
    ...(googleClientId && googleClientSecret ? {
        socialProviders: {
            google: {
                clientId: googleClientId,
                clientSecret: googleClientSecret
            }
        }
    } : {}),
    account: {
        accountLinking: {
            enabled: false
        }
    },
    session: {
        expiresIn: 60 * 60 * 24 * 7,
        updateAge: 60 * 60 * 24
    },
    databaseHooks: {
        user: {
            create: {
                after: async (user) => {
                    await getAletCloudPool().query(
                        `INSERT INTO public.profiles
                            (auth_user_id, full_name, email, role, country, timezone)
                         VALUES ($1, $2, $3, 'PARTICIPANT', 'Ethiopia', 'Africa/Addis_Ababa')
                         ON CONFLICT (auth_user_id) DO NOTHING`,
                        [user.id, user.name, user.email]
                    );
                }
            }
        }
    }
});
