# Runbook — operação

O que fazer quando algo dá errado. Primeiro lugar para olhar: **`/fontes`** (frescor contra o SLA, últimas execuções,
últimos erros mascarados, problemas de qualidade). Depois: a execução no GitHub Actions (workflow **Ingestão**,
`.github/workflows/ingest.yml`) e a tabela `ingestion_runs`.

## 1. Uma fonte falhou ou está atrasada
| Fonte | SLA | Agenda (horário de Brasília) |
|---|---|---|
| Banco Central (PTAX) | 1 dia útil | dias úteis 14:00 |
| Comex Stat | 40 dias | diário 07:00 (só ingere se a data de atualização mudou) |
| ANTAQ | 120 dias | segundas 06:00 — **fora do ar desde 23/06/2026**, conector adiado (prompt 08) |
| Portal Único Siscomex | 2 h em horário comercial | a cada 30 min, 08:00–18:30, dias úteis |
| Importação de CSV | 7 dias | manual (`/admin/importar`) |

1. Em `/fontes`, leia o **último erro** da fonte. Ele já vem mascarado (sem token, CNPJ ou número de declaração).
2. Classifique:
   - **429 / limite**: o cliente HTTP já espera e tenta de novo (Comex Stat pede 10 s). Se repetir, espere a próxima
     agenda. Não diminua os intervalos.
   - **5xx / tempo esgotado**: instabilidade da fonte. Confira a página da fonte; rode de novo mais tarde.
   - **Erro de validação (Zod)**: a fonte **mudou o formato**. Não force. Grave uma resposta real
     (`pnpm fixtures:record --source=<fonte>`), atualize o schema Zod e `docs/DATA_SOURCES.md` no mesmo commit.
   - **401/403 no Siscomex**: certificado vencido, senha errada ou perfil sem permissão — veja a seção 3.
3. Rode de novo: em `/fontes`, **Rodar agora** (admin) — ou, no GitHub, *Actions → Ingestão → Run workflow*, tarefa da
   fonte. Localmente: `pnpm ingest --source=<fonte>`.
4. Confirme em `/fontes` que a fonte voltou a "em dia" e rode `pnpm job:quality` (ou a tarefa `quality`).

`pnpm job:freshness` sai com código 1 se alguma fonte atrasou — útil para um alerta externo.

## 2. Reprocessar
A ingestão é **idempotente**: cada repositório grava por chave natural (`onConflict`), então rodar de novo não
duplica linhas.
- **Comex Stat**: `pnpm ingest --source=comexstat --force` (ou *Run workflow* com "Reprocessar" marcado) baixa de novo
  mesmo sem atualização na API — use quando o MDIC revisar números já publicados.
- **PTAX**: `pnpm ingest --source=bcb` refaz a janela e corrige cotações faltantes.
- **Siscomex**: `pnpm ingest --source=siscomex` consulta de novo as DUIMPs não desembaraçadas e as atualizadas nas
  últimas 72 h (até 200 por execução). Datas de canal e desembaraço já gravadas nunca são movidas.
- **CSV**: reenviar o arquivo corrigido; linhas com a mesma chave são atualizadas.
- Depois de reprocessar: `pnpm job:quality` e, se mexeu em contêineres, `pnpm job:alerts`.

O Claude Code não roda a ingestão real do Siscomex (`.claude/settings.json`): quem executa é uma pessoa.

## 3. Rotacionar o certificado e-CNPJ (Siscomex)
1. Gere/renove o certificado ICP-Brasil A1 (`.pfx`) com o responsável legal. Não envie o arquivo por e-mail ou chat.
2. Converta para base64 numa máquina confiável (`base64 -w0 certificado.pfx` no Linux, `[Convert]::ToBase64String(
   [IO.File]::ReadAllBytes("certificado.pfx"))` no PowerShell) e apague cópias temporárias.
3. No GitHub: *Settings → Secrets and variables → Actions*, substitua `SISCOMEX_PFX_BASE64` e
   `SISCOMEX_PFX_PASSWORD`. Nada no repositório muda.
4. Rode *Run workflow → siscomex* e confira `/fontes`. O token do Portal Único vive só na memória de cada execução,
   então a próxima já autentica com o certificado novo (respeitando os 60 s entre autenticações).
5. Revogue o certificado antigo depois de confirmar que o novo funciona.

## 4. Outras situações
- **Ninguém consegue entrar**: confira `ALLOWED_EMAIL_DOMAINS` e `ALLOWED_EMAILS` (as duas vazias bloqueiam todo mundo), `AUTH_SECRET`,
  `AUTH_RESEND_KEY` e `AUTH_EMAIL_FROM` no Vercel. Sessões ficam na tabela `sessions`; apagar as linhas de um usuário
  encerra as sessões dele.
- **Alguém precisa virar admin**: inclua o e-mail em `ADMIN_EMAILS` (vale no primeiro login) ou mude `users.role`
  para `admin` no banco.
- **API respondendo 429**: um usuário passou de `API_RATE_LIMIT` consultas por minuto (padrão 240). Normalmente é
  uma aba presa em recarga; o limite volta sozinho no minuto seguinte.
- **"Rodar agora" diz "não configurado"**: faltam `GITHUB_DISPATCH_TOKEN` (permissão só de Actions do repositório),
  `GITHUB_REPOSITORY` ou `GITHUB_DISPATCH_REF` no servidor.
- **Retenção LGPD**: `pnpm db:prune --dry-run` conta o que sairia (padrão 60 meses, `DATA_RETENTION_MONTHS`); sem
  `--dry-run` apaga.
- **Alerta no Teams "falhou 2 vezes seguidas" / "passou do prazo"**: vem de `pnpm job:ops` (a cada hora, junto dos
  alertas de free time). Siga a seção 1 para a fonte citada. O aviso sai uma vez por incidente; acompanhe em `/fontes`.

## 5. Migrações e backups
**Migração destrutiva.** O build de staging/produção para com "Migração destrutiva pendente" quando uma migração
nova tem `DROP TABLE/COLUMN`, `TRUNCATE`, `DELETE`, `ALTER COLUMN … TYPE` ou `RENAME`. Nada foi aplicado.
1. Confirme que a mudança é intencional e que o código novo não lê mais o que vai sumir (prefira duas etapas: um
   deploy que para de usar a coluna, outro que a remove).
2. Garanta um ponto de restauração: o point-in-time do Neon cobre a janela configurada; para uma cópia fora do Neon,
   rode *Actions → Backup → Run workflow*.
3. Aprove só aquela migração: na Vercel, `ALLOW_DESTRUCTIVE_MIGRATIONS=<tag>` (ex.: `0004_drop_legacy`) no ambiente,
   faça o redeploy e **apague a variável** depois.

**Restaurar.**
- Erro recente (dados apagados, migração ruim): Neon → *Branches → Restore* para o instante anterior (point-in-time).
  Restaure primeiro num branch novo, confira, e só então troque o `DATABASE_URL`.
- A partir do export semanal: baixe o artefato `comex-operacional-AAAA-MM-DD.dump.gpg` (*Actions → Backup*, 90 dias)
  e, numa máquina confiável:
  `gpg --decrypt comex-operacional-AAAA-MM-DD.dump.gpg > dump && pg_restore --no-owner --data-only -d "$DATABASE_URL" dump && rm dump`.
  O export tem só as tabelas operacionais; Comex Stat e PTAX voltam com `pnpm bootstrap:prod`.
- Ensaie a restauração num branch do Neon a cada trimestre.

## 6. Ambientes e deploy
Decisões em `docs/adr/0005-deploy.md`. Preparação (uma vez):
1. **GitHub**: repositório privado, `main` protegida (exige o workflow **CI** verde e PR):
   `gh api -X PUT repos/<dono>/<repo>/branches/main/protection --input .github/branch-protection.json`.
   Crie os *Environments* `production` e `staging` (Settings → Environments).
2. **Neon**: projeto na região de São Paulo (ou a mais próxima), com point-in-time ligado. Branches: principal
   (produção), `staging` e `preview-base` **vazio** (nunca derivado de produção). Integração Neon ↔ Vercel criando um
   branch por preview a partir de `preview-base`.
3. **Vercel**: importe o repositório (framework Next.js; `vercel.json` já define `gru1` e `pnpm vercel-build`). Em
   *Settings → Environment Variables*:

   | Variável | Produção | Preview (branch `staging`) | Preview (demais) |
   |---|---|---|---|
   | `DATABASE_URL` | Neon principal | Neon `staging` | integração Neon (automático) |
   | `AUTH_SECRET` (≥ 32 caracteres) | próprio | próprio | próprio |
   | `AUTH_RESEND_KEY`, `AUTH_EMAIL_FROM` | sim | sim | opcional |
   | `ALLOWED_EMAIL_DOMAINS` e/ou `ALLOWED_EMAILS`, `ADMIN_EMAILS` | sim | sim | sim |
   | `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPOSITORY` | sim | sim | — |
   | `SISCOMEX_*` | quando aprovado | validação | — |

   Ative *Deployment Protection → Protection Bypass for Automation* e guarde o segredo para o smoke.
4. **GitHub Environments** (secrets por ambiente): `DATABASE_URL`; `TEAMS_WEBHOOK_URL`; `RESEND_API_KEY` e variáveis
   `ALERT_*`; `SMOKE_SESSION_TOKEN`; `VERCEL_AUTOMATION_BYPASS_SECRET`; em produção também `BACKUP_PASSPHRASE`
   (≥ 20 caracteres, guardada também fora do GitHub) e, quando houver, `SISCOMEX_PFX_BASE64`/`SISCOMEX_PFX_PASSWORD`.
5. **Primeira carga** de cada banco: `DATABASE_URL=<neon> pnpm bootstrap:prod` (idempotente; leva minutos — o Comex
   Stat pede 10 s a cada 429). Pode rodar de novo se uma fonte falhar.
6. **Entrar com Google** (opcional): Google Cloud Console → *APIs e serviços* → *Tela de consentimento OAuth*
   (tipo **Externo**, nome do app, seu e-mail; em *Público-alvo*, adicione como **usuário de teste** cada e-mail que
   vai entrar enquanto o app estiver "Em teste") → *Credenciais* → *Criar credenciais* → **ID do cliente OAuth**,
   tipo **Aplicativo da Web**, *URI de redirecionamento autorizado*:
   `https://<dominio-de-producao>/api/auth/callback/google`. Copie o ID e o segredo para `AUTH_GOOGLE_ID` e
   `AUTH_GOOGLE_SECRET` (Vercel, **só Production** — os previews mudam de endereço a cada deploy e continuam com o
   link por e-mail) e faça o redeploy. Quem entra continua limitado a `ALLOWED_EMAILS`/`ALLOWED_EMAIL_DOMAINS`.
7. **Sessão do smoke** (por ambiente): `DATABASE_URL=<neon> pnpm -s smoke:session | gh secret set SMOKE_SESSION_TOKEN --env <ambiente>`.
   Vale 90 dias, só leitura (`smoke@exemplo.dev`). Para revogar: apague as linhas desse usuário em `sessions`.

Deploy do dia a dia: PR → preview com simulação; merge em `staging` → staging + smoke; merge em `main` → produção +
smoke (`.github/workflows/deploy-smoke.yml`). Rollback: Vercel → *Deployments → Instant Rollback* (o banco não volta;
por isso as migrações são aditivas).

## 7. Checklist de go-live
- [ ] `main` protegida exigindo CI verde; Environments `production` e `staging` criados com os secrets da seção 6.
- [ ] Variáveis da Vercel conferidas: o build mostra `Ambiente: production` e não reclama de nenhuma variável.
- [ ] Domínios e e-mails permitidos (`ALLOWED_EMAIL_DOMAINS`, `ALLOWED_EMAILS`) e administradores (`ADMIN_EMAILS`) corretos; login por e-mail
      testado de ponta a ponta (link chega, entra, sai).
- [ ] `pnpm bootstrap:prod` concluído sem ERRO; `/fontes` mostra Comex Stat e PTAX "em dia".
- [ ] Alertas testados: *Actions → Ingest → Run workflow → ops* e uma mensagem de teste no canal do Teams; alerta de
      free time chega por e-mail.
- [ ] Certificado e-CNPJ instalado nos secrets e Siscomex validado em staging antes de `SISCOMEX_ALLOW_PRODUCTION`.
- [ ] Dados reais substituindo o seed: nenhuma linha `source='sim'` em produção
      (`select count(*) from shipments where source = 'sim'` = 0) e operação carregada por CSV/Siscomex.
- [ ] Selo "exemplo" sumiu de todas as páginas; smoke de produção verde.
- [ ] Backup: point-in-time ligado no Neon e primeira execução do workflow **Backup** com artefato gerado; ensaio
      de restauração feito num branch.
- [ ] `/api/health` monitorado de fora (ex.: monitor de uptime a cada 5 min).
