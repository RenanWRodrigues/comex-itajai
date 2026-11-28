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
- **Acesso ao app**: Auth.js com login por e-mail (link mágico) + lista de domínios permitidos (`ALLOWED_EMAIL_DOMAINS`);
  rotas `/admin/*` exigem papel `admin`.
- **Cabeçalhos**: CSP restritiva (sem `unsafe-eval`), `frame-ancestors 'none'`, HSTS.
- **Uploads CSV** (`/admin/importar`, prompt 11): limite 10 MB (conferido no navegador e no servidor), validação Zod
  linha a linha **refeita no servidor** antes de gravar, gravação em transação (tudo ou nada), registro em
  `ingestion_runs` (`source='csv'`, usuário). Células de texto que começam com `=`, `+`, `-`, `@`, tab ou CR ganham um
  apóstrofo na frente (nunca viram fórmula ao reabrir em planilha). Erros gravados passam pelo mascaramento.
- **Login provisório** (até o prompt 19): `/api/dev/login?role=admin|viewer` grava um cookie de sessão de
  desenvolvimento; **não existe em produção** (404) e pode ser desligado com `DEV_LOGIN=off`. Em produção, até o
  Auth.js, ninguém entra em `/admin/*`. O parâmetro `next` só aceita caminhos do próprio app (sem redirecionamento aberto).
- **Dependências**: `pnpm audit` no CI; Renovate semanal.
