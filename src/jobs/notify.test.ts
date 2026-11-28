import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createNotifiers } from './notify';

const TEAMS = 'https://contoso.webhook.office.com/webhookb2/SEGREDO-NA-URL';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const msg = { subject: 'Assunto', text: 'Corpo' };

describe('createNotifiers', () => {
  it('sem variáveis não há canal; e-mail exige chave, remetente e destinatário', () => {
    expect(createNotifiers({})).toEqual([]);
    expect(createNotifiers({ RESEND_API_KEY: 'k', ALERT_EMAIL_FROM: 'a@x.com' })).toEqual([]);
    const all = createNotifiers({ RESEND_API_KEY: 'k', ALERT_EMAIL_FROM: 'a@x.com', ALERT_EMAIL_TO: 'b@x.com', TEAMS_WEBHOOK_URL: TEAMS });
    expect(all.map((n) => n.channel)).toEqual(['email', 'teams']);
  });

  it('envia e-mail pela Resend com a chave no cabeçalho e vários destinatários', async () => {
    let body: unknown;
    let auth: string | null = null;
    server.use(
      http.post('https://api.resend.com/emails', async ({ request }) => {
        auth = request.headers.get('authorization');
        body = await request.json();
        return HttpResponse.json({ id: '1' });
      }),
    );
    const [email] = createNotifiers({ RESEND_API_KEY: 're_test', ALERT_EMAIL_FROM: 'alertas@x.com', ALERT_EMAIL_TO: 'a@x.com, b@x.com' });
    await email!.send(msg);
    expect(auth).toBe('Bearer re_test');
    expect(body).toEqual({ from: 'alertas@x.com', to: ['a@x.com', 'b@x.com'], subject: 'Assunto', text: 'Corpo' });
  });

  it('envia ao Teams e, em erro, não expõe a URL do webhook', async () => {
    let body: unknown;
    server.use(
      http.post(TEAMS, async ({ request }) => {
        body = await request.json();
        return new HttpResponse('1');
      }),
    );
    const [teams] = createNotifiers({ TEAMS_WEBHOOK_URL: TEAMS });
    await teams!.send(msg);
    expect(body).toEqual({ text: '**Assunto**\n\nCorpo' });

    server.use(http.post(TEAMS, () => new HttpResponse('bad', { status: 400 })));
    const err = (await teams!.send(msg).catch((e: unknown) => e)) as Error;
    expect(err.message).toBe('Teams respondeu HTTP 400.');
    expect(String(err.stack)).not.toContain('SEGREDO');
  });

  it('rejeita webhook sem https', () => {
    expect(() => createNotifiers({ TEAMS_WEBHOOK_URL: 'http://x.test/hook' })).toThrow(/https/);
  });
});
