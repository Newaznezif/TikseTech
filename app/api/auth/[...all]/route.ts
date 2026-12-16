import { toNextJsHandler } from 'better-auth/next-js';
import { betterAuthServer } from '@/lib/better-auth';

export const runtime = 'nodejs';

export const { GET, POST } = toNextJsHandler(betterAuthServer);
