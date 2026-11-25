---
description: Verifica se as APIs externas ainda respondem no formato esperado
---
Rode `pnpm test:live`. Para cada fonte que falhar, compare a resposta com o schema Zod, grave nova fixture anonimizada e proponha a atualização do schema e de docs/DATA_SOURCES.md. Não altere código de produção sem minha confirmação.
