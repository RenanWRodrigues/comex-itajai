/**
 * Shared shell of the dashboard API route handlers: session check, the app database, JSON with cache headers and
 * errors as `{ error }` in pt-BR. Unexpected errors are logged (masked) and answered with a generic 500 — never the
 * database message.
 */
import 'server-only';
import { getDb } from '@/db/app';
import type { Db } from '@/db/client';
import type { User } from '@/lib/auth/session';
import { appNow } from '@/lib/clock';
import { createLogger, redactString } from '@/lib/log';
import { requireUser } from './auth';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Same as `revalidate = 300` of the routes: the data changes at most every ingestion. Private: it needs a session. */
export const CACHE_CONTROL = 'private, max-age=300';

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { 'Cache-Control': CACHE_CONTROL, ...init.headers } });
}

export function errorResponse(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export type ApiContext = { req: Request; url: URL; db: Db; user: User; now: Date };

const log = createLogger().child({ component: 'api' });

/** Wraps a GET handler: 401 without session, 400 for ApiError(400), 500 for anything unexpected. */
export function apiHandler(handler: (ctx: ApiContext) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    try {
      const user = await requireUser(req, getDb);
      if (!user) return errorResponse(401, 'Faça login para acessar os dados.');
      const body = await handler({ req, url, db: await getDb(), user, now: appNow() });
      return json(body);
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e.status, e.message);
      log.error('api.error', { path: url.pathname, error: redactString((e as Error)?.message ?? String(e)) });
      return errorResponse(500, 'Erro interno ao consultar os dados. Tente de novo em instantes.');
    }
  };
}
