/** Auth.js endpoints (sign-in, magic-link callback, sign-out, CSRF). */
import { handlers } from '@/auth';

export const runtime = 'nodejs';
export const { GET, POST } = handlers;
