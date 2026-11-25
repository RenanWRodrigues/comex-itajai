# ADR 0003 — Ingestão agendada, leitura só do banco
Status: aceito · 2026-11

Decisão: nenhuma página chama API externa. Jobs agendados (GitHub Actions) gravam no Postgres; páginas leem do banco
com cache de 5 min. Motivos: limites das APIs (429 no Comex Stat, 60 s entre autenticações no Portal Único),
latência e auditabilidade (`ingestion_runs`).
