# ADR 0001 — Stack: Next.js + PostgreSQL + Drizzle
Status: aceito · 2026-11

Contexto: app interno com dashboards, ingestão agendada, uploads e autenticação; time pequeno; hospedagem gratuita/baixa.
Decisão: Next.js 15 (App Router) com Server Components; PostgreSQL (Neon) com Drizzle; PGlite em testes; pnpm.
Consequências: um só repositório e linguagem; consultas tipadas; testes de banco rápidos sem Docker.
Alternativas: Power BI (sem 3D próprio e sem mTLS no Siscomex); Python/Dash (menos aderente ao design Ylumora).
