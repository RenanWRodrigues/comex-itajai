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
- **Ninguém consegue entrar**: confira `ALLOWED_EMAIL_DOMAINS` (vazio bloqueia todo mundo), `AUTH_SECRET`,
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
