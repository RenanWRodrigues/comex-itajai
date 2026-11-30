import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { dispatchWorkflow } from './dispatch';

const TOKEN = 'ghp_SEGREDO_DE_TESTE_0123456789';
const env = { GITHUB_DISPATCH_TOKEN: TOKEN, GITHUB_REPOSITORY: 'ylumora/comex-itajai' };
const admin = { id: '1', email: 'admin@exemplo.dev', role: 'admin' as const };
const viewer = { id: '2', email: 'viewer@exemplo.dev', role: 'viewer' as const };
const URL_ = 'https://api.github.com/repos/ylumora/comex-itajai/actions/workflows/ingest.yml/dispatches';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

it('dispara workflow só para admin e sem expor o token', async () => {
  let auth: string | null = null;
  let body: unknown;
  server.use(
    http.post(URL_, async ({ request }) => {
      auth = request.headers.get('authorization');
      body = await request.json();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const ok = await dispatchWorkflow(admin, 'bcb', { env });
  expect(ok.ok).toBe(true);
  expect(auth).toBe(`Bearer ${TOKEN}`);
  expect(body).toEqual({ ref: 'main', inputs: { task: 'bcb', environment: 'production' } });
  expect(JSON.stringify(ok)).not.toContain(TOKEN);

  // viewer: refused before any request (MSW would fail an unexpected call)
  const denied = await dispatchWorkflow(viewer, 'bcb', { env });
  expect(denied).toEqual({ ok: false, message: 'Só administradores podem disparar a ingestão.' });
  expect(await dispatchWorkflow(null, 'bcb', { env })).toMatchObject({ ok: false });
});

describe('dispatchWorkflow', () => {
  it('erros do GitHub viram mensagem com o status, nunca o corpo nem o token', async () => {
    server.use(http.post(URL_, () => HttpResponse.json({ message: `bad credentials ${TOKEN}` }, { status: 401 })));
    const r = await dispatchWorkflow(admin, 'comexstat', { env });
    expect(r).toEqual({ ok: false, message: 'O GitHub recusou o disparo (HTTP 401): confira as permissões do token.' });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    server.use(http.post(URL_, () => new HttpResponse(null, { status: 404 })));
    expect((await dispatchWorkflow(admin, 'comexstat', { env })).message).toMatch(/HTTP 404/);
    server.use(http.post(URL_, () => new HttpResponse(null, { status: 500 })));
    expect((await dispatchWorkflow(admin, 'comexstat', { env })).message).toMatch(/HTTP 500/);
    server.use(http.post(URL_, () => HttpResponse.error()));
    expect((await dispatchWorkflow(admin, 'comexstat', { env })).message).toMatch(/Não foi possível falar com o GitHub/);
  });

  it('sem configuração, tarefa desconhecida ou repositório inválido não chama o GitHub', async () => {
    expect((await dispatchWorkflow(admin, 'bcb', { env: {} })).message).toMatch(/não configurado/);
    expect((await dispatchWorkflow(admin, 'rm -rf', { env })).message).toBe('Tarefa desconhecida.');
    expect((await dispatchWorkflow(admin, 'bcb', { env: { ...env, GITHUB_REPOSITORY: 'x/y/../z?' } })).message).toMatch(/não configurado/);
  });

  it('o deploy de staging dispara a ingestão de staging; preview não dispara nada', async () => {
    let body: unknown;
    server.use(
      http.post(URL_, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await dispatchWorkflow(admin, 'bcb', { env: { ...env, VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'staging' } });
    expect(body).toEqual({ ref: 'main', inputs: { task: 'bcb', environment: 'staging' } });
    await dispatchWorkflow(admin, 'ops', { env: { ...env, VERCEL_ENV: 'production' } });
    expect(body).toEqual({ ref: 'main', inputs: { task: 'ops', environment: 'production' } });
    // Preview (a PR's Neon branch): no scheduled environment owns that database — refused before any request.
    expect((await dispatchWorkflow(admin, 'bcb', { env: { ...env, VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feat/x' } })).message).toMatch(/preview/);
  });

  it('usa o ref configurado', async () => {
    let body: unknown;
    server.use(
      http.post(URL_, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await dispatchWorkflow(admin, 'alerts', { env: { ...env, GITHUB_DISPATCH_REF: 'release' } });
    expect(body).toEqual({ ref: 'release', inputs: { task: 'alerts', environment: 'production' } });
  });
});
