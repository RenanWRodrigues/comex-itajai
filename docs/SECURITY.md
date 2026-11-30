# Segurança e privacidade

- **Segredos** só em variáveis de ambiente do servidor (Vercel/GitHub Secrets). `.env.example` lista nomes, nunca valores.
- **Certificado e-CNPJ do Siscomex**: armazenado como base64 em `SISCOMEX_PFX_BASE64` + `SISCOMEX_PFX_PASSWORD`;
  carregado em memória só no job; nunca no bundle do cliente, nunca em log, nunca em disco persistente.
- **Tokens do Portal Único** (Set-Token/X-CSRF-Token) mantidos em memória do processo do job; não persistir.
- **Logs**: só pelo logger de `src/lib/log.ts` (JSON por linha; `LOG_LEVEL`, silencioso nos testes). Todo campo passa
  por `redact()`: chaves sensíveis (`Authorization`, `X-CSRF-Token`, `Set-Token`, cookies, senhas, tokens, certificado)
  viram `[redacted]` e qualquer texto tem CNPJ, CPF, DUIMP/DI/DU-E, `Bearer`, JWT e senha em URL mascarados. O cliente
  HTTP registra método, URL sem query, status, duração e tentativa — nunca headers nem corpo. Erros gravados em
  `ingestion_runs` e `data_quality_issues` também passam pelo mascaramento.
- **Portal Único** (`src/connectors/siscomex`): variáveis só do servidor, lidas só no job — `SISCOMEX_ENABLED`
  (padrão desligado), `SISCOMEX_BASE_URL` (padrão validação; **produção exige** `SISCOMEX_ALLOW_PRODUCTION=true`),
  `SISCOMEX_ROLE_TYPE` (padrão `IMPEXP`), `SISCOMEX_MAX_RPM`, `SISCOMEX_PFX_BASE64` + `SISCOMEX_PFX_PASSWORD`. O
  certificado vira um `undici.Agent` (mTLS) em memória; nada é gravado em disco. Tokens (`Set-Token`, `X-CSRF-Token`)
  ficam só na memória do `AuthGate` (até 55 min; nunca duas autenticações em menos de 60 s; autenticação nunca é
  repetida automaticamente). Erros e logs não carregam token, certificado nem número de DUIMP (mascarado, inclusive
  em URL). `security.test.ts` falha se uma fixture tiver certificado, token ou CNPJ, ou se o código embutir certificado.
  O Claude Code não pode rodar `pnpm ingest --source=siscomex` (`.claude/settings.json`): quem executa é o usuário.
- **Alertas** (`src/jobs/notify.ts`): `RESEND_API_KEY` e `TEAMS_WEBHOOK_URL` ficam em *secrets* do GitHub Actions;
  `ALERT_EMAIL_FROM`, `ALERT_EMAIL_TO` e `ALERT_THRESHOLD` em variáveis de repositório. A URL do webhook do Teams
  carrega o segredo no caminho: o cliente HTTP desse canal não registra nada e o erro diz só o status HTTP. Webhook sem
  `https://` é recusado. As mensagens levam número de contêiner, armador e terminal — nunca CNPJ nem dado de cliente.
- **Fixtures**: `pnpm fixtures:record` anonimiza (documentos com o mesmo formato e outros dígitos, e-mails e nomes
  trocados, credenciais removidas) e se recusa a gravar arquivo em que sobrou credencial. Siscomex exige
  `--i-understand-real-data`. Revise sempre antes de commitar.
- **LGPD**: dados de embarque podem conter dados de clientes/fornecedores. Guardar o mínimo; nomes de contraparte
  opcionais; política de retenção configurável (`DATA_RETENTION_MONTHS`, padrão 60 meses): `pnpm db:prune` apaga
  embarques (e, em cascata, contêineres, declarações, eventos, faturas e alertas) cuja última atividade é anterior ao
  limite. Estatísticas públicas (Comex Stat, ANTAQ, PTAX) não têm dado pessoal e ficam. Use `--dry-run` para só contar.
- **Scripts de banco** (`db:migrate`, `seed:sim`, `db:prune`) não carregam `.env*` sozinhos e nunca imprimem a
  `DATABASE_URL`; sem ela usam o PGlite local `.data/dev` (fora do git). `seed:sim` recusa Postgres remoto sem
  `--allow-remote`, para dados simulados não irem à produção por engano. Erros de consulta mostram só o motivo do
  banco, nunca os valores gravados.
- **Acesso ao app** (prompt 19): Auth.js v5 (`src/auth.ts`) com login por e-mail (link mágico via Resend, válido por
  15 min, uso único) e **sessões no banco** (`sessions`; o cookie `authjs.session-token` guarda só um token aleatório,
  httpOnly, SameSite=Lax, 30 dias). Só entram e-mails dos domínios de `ALLOWED_EMAIL_DOMAINS` (domínio exato) e os
  endereços exatos de `ALLOWED_EMAILS` (para uma pessoa num provedor público, sem liberar o provedor inteiro); as duas
  vazias = ninguém, *fail closed*. "Entrar com Google" (opcional, `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`) passa pelas
  mesmas listas e exige `email_verified` do Google, porque a conta Google é ligada ao usuário de mesmo e-mail; `ADMIN_EMAILS` viram `admin` no primeiro login, o resto `viewer` (papel na tabela `users`).
  O `middleware.ts` só faz a checagem otimista (sem cookie → `/login` ou 401); páginas, APIs e o CSV validam o token na
  tabela `sessions` a cada pedido (`db/repos/sessions.ts`), então cookie vencido ou forjado não dá acesso. `/admin/*`
  exige `admin`. Públicos: `/login`, `/api/auth/*`, `/api/health`, assets. Variáveis só do servidor: `AUTH_SECRET`
  (obrigatória em produção), `AUTH_RESEND_KEY`, `AUTH_EMAIL_FROM`, `ALLOWED_EMAIL_DOMAINS`, `ADMIN_EMAILS`. Sem
  `AUTH_RESEND_KEY` fora de produção, o link vai para o log do servidor.
- **"Rodar agora"** (`/fontes`, só admin, conferido de novo na server action): dispara o workflow pela API do GitHub
  com `GITHUB_DISPATCH_TOKEN` (permissão só de Actions do repositório), `GITHUB_REPOSITORY` e `GITHUB_DISPATCH_REF`.
  O token nunca vai ao navegador; a resposta mostra só uma mensagem e o status HTTP.
- **Cabeçalhos** (prompt 20): `middleware.ts` envia a **CSP com nonce por pedido** (`src/lib/security/csp.ts`): em
  produção `script-src 'self' 'nonce-…' 'strict-dynamic'`, nunca `unsafe-eval` nem `unsafe-inline` em scripts,
  `connect-src 'self'` (o navegador nunca fala com APIs externas), `object-src 'none'`, `frame-ancestors 'none'`. O
  `next dev` avalia código com `eval`, então em desenvolvimento a CSP fica só com as diretivas que não tocam scripts.
  `next.config.ts` envia em todas as rotas `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy`, `Permissions-Policy` (câmera, microfone, localização desligados), `Cross-Origin-Opener-Policy` e
  HSTS de 2 anos.
- **Limite de consultas**: a API interna (e o CSV de alertas) aceita até `API_RATE_LIMIT` consultas por minuto por
  usuário (padrão 240); acima disso responde 429 com `Retry-After`. A contagem é na memória de cada instância — serve
  para conter um script ou uma aba presa em recarga, não é cota exata.
- **Bundle do cliente**: `pnpm test:bundle` (no CI, depois do build) falha se o JavaScript enviado ao navegador tiver
  nomes de variáveis do servidor (`AUTH_SECRET`, `SISCOMEX_PFX`…), o host do Portal Único, certificado, chave privada
  ou token. `tests/security/fixtures.test.ts` faz a mesma busca por valores nas fixtures e modelos.
- **Auditoria**: `pnpm audit --audit-level=high` no CI. O `postcss` fixado pelo Next 15 (8.4.31, vulnerável) é trocado
  por 8.5.x via `overrides` em `pnpm-workspace.yaml` — remover quando o Next atualizar. O `esbuild` 0.18 que o
  `drizzle-kit` traz por `@esbuild-kit` (aviso moderado) também é trocado pelo 0.25 via `overrides`. `pnpm audit`: zero.
- **Zod no navegador**: a CSP de produção bloqueia `eval`; o Zod 4 testa `new Function` para compilar validadores e a
  CSP registrava a violação. Componentes de cliente que validam com Zod importam `src/app/_lib/zodBrowser.ts`
  (`jitless`), só no navegador.
- **Uploads CSV** (`/admin/importar`, prompt 11): limite 10 MB (conferido no navegador e no servidor), validação Zod
  linha a linha **refeita no servidor** antes de gravar, gravação em transação (tudo ou nada), registro em
  `ingestion_runs` (`source='csv'`, usuário). Células de texto que começam com `=`, `+`, `-`, `@`, tab ou CR ganham um
  apóstrofo na frente (nunca viram fórmula ao reabrir em planilha). Erros gravados passam pelo mascaramento.
- **Login de desenvolvimento**: `/api/dev/login?role=admin|viewer` abre uma sessão Auth.js de verdade para
  `admin@exemplo.dev`/`viewer@exemplo.dev`, sem e-mail; `/api/dev/fixtures` grava cenários de teste (só admin). Os dois
  **não existem em produção** (404) e podem ser desligados com `DEV_LOGIN=off`. O parâmetro `next` só aceita caminhos
  do próprio app (sem redirecionamento aberto).
- **Dependências**: `pnpm audit --audit-level=high` no CI; Renovate semanal.
- **Deploy** (prompt 21, `docs/adr/0005-deploy.md`): cada ambiente (preview, staging, produção) tem banco, `AUTH_SECRET`
  e GitHub Environment próprios — um segredo de staging nunca abre produção. `src/lib/env.ts` recusa subir sem as
  variáveis obrigatórias, com `AUTH_SECRET` curto, com PGlite ou com `APP_NOW` num ambiente publicado; as mensagens
  citam o nome da variável, nunca o valor. "Rodar agora" dispara só o ambiente do próprio deploy (nunca em preview).
- **Previews**: branch do Neon criado a partir de `preview-base` (vazio + simulação), nunca de produção — PRs não
  veem dados reais. Proteção de deploy da Vercel ligada; a automação passa só com `VERCEL_AUTOMATION_BYPASS_SECRET`.
- **Sessão do smoke**: `pnpm smoke:session` cria uma sessão de **leitura** (`smoke@exemplo.dev`, 90 dias) e imprime só
  o token, direto para `gh secret set`. Rotacione a cada 90 dias; revogue apagando as linhas do usuário em `sessions`.
- **Backup** (`.github/workflows/backup.yml`): só tabelas operacionais (sem `sessions`, `accounts`,
  `verification_tokens`), criptografadas com AES-256 (`gpg`, `BACKUP_PASSPHRASE`) antes de sair do runner; artefato
  privado por 90 dias. Guarde a senha também fora do GitHub, senão o backup é irrecuperável.
- **Migrações destrutivas** só com aprovação por nome (`ALLOW_DESTRUCTIVE_MIGRATIONS`), removida após o deploy.
