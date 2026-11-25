# ADR 0004 — Siscomex atrás de feature flag
Status: aceito · 2026-11

Decisão: `SISCOMEX_ENABLED=false` por padrão; conector usa simulação/fixtures até a empresa fornecer certificado e
perfil. Em produção, autenticação mTLS só no job, token reutilizado por até 55 min, nunca mais de uma autenticação por
minuto, fila serial de consultas com limite configurável.
