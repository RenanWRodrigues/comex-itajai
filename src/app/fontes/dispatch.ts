/**
 * "Rodar agora" of /fontes (prompt 19): starts the ingestion workflow through the GitHub API (workflow_dispatch).
 * Server only. Only admins; the token (GITHUB_DISPATCH_TOKEN) never leaves the server — results and errors carry
 * just a pt-BR message and the HTTP status, never the token, the URL with credentials or GitHub's body.
 */
import type { User } from '@/lib/auth/session';

export const DISPATCH_TASKS = ['bcb', 'comexstat', 'antaq', 'siscomex', 'quality', 'alerts'] as const;
export type DispatchTask = (typeof DISPATCH_TASKS)[number];
export type DispatchResult = { ok: boolean; message: string };

type Env = Record<string, string | undefined>;
const WORKFLOW = 'ingest.yml';
const REPO = /^[\w.-]+\/[\w.-]+$/;
const REF = /^[\w./-]{1,100}$/;

export async function dispatchWorkflow(user: User | null, task: string, opts: { env?: Env; fetcher?: typeof fetch } = {}): Promise<DispatchResult> {
  const env = opts.env ?? process.env;
  if (user?.role !== 'admin') return { ok: false, message: 'Só administradores podem disparar a ingestão.' };
  if (!(DISPATCH_TASKS as readonly string[]).includes(task)) return { ok: false, message: 'Tarefa desconhecida.' };
  const token = env.GITHUB_DISPATCH_TOKEN?.trim();
  const repo = env.GITHUB_REPOSITORY?.trim();
  const ref = env.GITHUB_DISPATCH_REF?.trim() || 'main';
  if (!token || !repo || !REPO.test(repo) || !REF.test(ref)) {
    return { ok: false, message: 'Disparo manual não configurado neste ambiente (GITHUB_DISPATCH_TOKEN e GITHUB_REPOSITORY no servidor).' };
  }
  try {
    const res = await (opts.fetcher ?? fetch)(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'ylumora-comex-itajai',
      },
      body: JSON.stringify({ ref, inputs: { task } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 204) return { ok: true, message: `Ingestão "${task}" solicitada. Acompanhe a execução no GitHub Actions; esta página atualiza na próxima visita.` };
    if (res.status === 401 || res.status === 403) return { ok: false, message: `O GitHub recusou o disparo (HTTP ${res.status}): confira as permissões do token.` };
    if (res.status === 404) return { ok: false, message: 'O GitHub não encontrou o workflow ou o repositório (HTTP 404).' };
    return { ok: false, message: `O GitHub respondeu HTTP ${res.status}. Tente de novo em instantes.` };
  } catch {
    return { ok: false, message: 'Não foi possível falar com o GitHub agora. Tente de novo em instantes.' };
  }
}
