# ADR 0002 — Motor 3D próprio em canvas 2D
Status: aceito · 2026-11

Contexto: bibliotecas 3D via WebGL/CDN (ECharts GL) não renderizaram em parte dos navegadores/iframes testados.
Decisão: portar `design-reference/lite3d.js` para `src/lib/lite3d` em TypeScript: globo ortográfico rasterizado por
pixel com iluminação, rotas por grande círculo com elevação, colunas radiais, barras 3D com perspectiva e superfície 3D.
Consequências: zero dependência de GPU; controle total do visual; custo de CPU controlado com raster de resolução fixa
(400 px) e pausa fora da tela. Se um dia for preciso WebGL, criar adaptador com a mesma interface (`Globe3D`, `Bars3D`).
