# Segurança e privacidade

- **Segredos** só em variáveis de ambiente do servidor (Vercel/GitHub Secrets). `.env.example` lista nomes, nunca valores.
- **Certificado e-CNPJ do Siscomex**: armazenado como base64 em `SISCOMEX_PFX_BASE64` + `SISCOMEX_PFX_PASSWORD`;
  carregado em memória só no job; nunca no bundle do cliente, nunca em log, nunca em disco persistente.
- **Tokens do Portal Único** (Set-Token/X-CSRF-Token) mantidos em memória do processo do job; não persistir.
- **Logs**: redator que mascara CNPJ, CPF, números de declaração e headers `Authorization`/`X-CSRF-Token`.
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
- **Uploads CSV**: limite 10 MB, validação Zod linha a linha, sem execução de fórmulas (prefixo `=,+,-,@` vira texto).
- **Dependências**: `pnpm audit` no CI; Renovate semanal.
