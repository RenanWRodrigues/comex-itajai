---
name: motor-3d
description: Use ao criar, alterar ou depurar gráficos 3D (globo de rotas, barras 3D, superfície 3D) ou o motor src/lib/lite3d. Explica as convenções matemáticas, a API, desempenho e como testar.
---

# Motor 3D (lite3d)

Referência funcional: `design-reference/lite3d.js` (JavaScript, já validado visualmente). O motor em produção é a
versão TypeScript em `src/lib/lite3d/` com a mesma API.

## Convenções
- Coordenadas geográficas `[lon, lat]` em graus. Altitude `h` relativa ao raio (0 = superfície, 0,3 = 30% acima).
- Globo ortográfico. Rotação: `lon0` (yaw) e `lat0` (tilt). Ponto visível se `z > 0` ou se, elevado, fica fora do disco.
  - Direta: `x1 = cosφ·sin(λ−λ0)`, `y1 = sinφ`, `z1 = cosφ·cos(λ−λ0)`; `y = y1·cosφ0 − z1·sinφ0`; `z = y1·sinφ0 + z1·cosφ0`.
  - Inversa (raster): `y1 = y·cosφ0 + z·sinφ0`, `z1 = −y·sinφ0 + z·cosφ0`, `φ = asin(y1)`, `λ = λ0 + atan2(x, z1)`.
- Barras/superfície: mundo `(X, Y, Z)` com Y para cima; câmera `yaw` e `pitch` (olhando de cima):
  `x1 = X cosθ − Z sinθ`, `z1 = X sinθ + Z cosθ`, `y2 = Y cosψ + z1 sinψ`, `z2 = −Y sinψ + z1 cosψ`, perspectiva `k = S·d/(d+z2)`.
  Desenho pelo algoritmo do pintor (mais distante primeiro) e faces com normal voltada para a câmera.

## Módulos
| Arquivo | Exporta |
|---|---|
| `math.ts` | `projectOrtho`, `unprojectOrtho`, `slerpPath`, `cameraProject`, `faceVisible`, `pointInPolygon` |
| `world.ts` | `loadWorld()` (TopoJSON → anéis), `paintTexture()` |
| `globe.ts` | `createGlobe(host, opts)` → `{ setData, setSpin, zoom, home, destroy }` |
| `bars.ts` | `createBars3D(host, opts)` → `{ setData, setSpin, destroy }` |
| `surface.ts` | `createSurface3D(host, opts)` → grade (x × y) → z com cores por valor |
| `loop.ts` | laço com `requestAnimationFrame`, pausa fora da tela (`IntersectionObserver`) e aba oculta |
| `labels.ts` | colisão de rótulos e clamp dentro do canvas |
| `scene.ts` | câmera, enquadramento, piso, eixos, arrasto/giro/zoom compartilhados por barras e superfície |
| `dom.ts` | canvas + dica (texto puro via `textContent`, nunca HTML), `observeSize`, `fitCanvas` |
| `theme.ts` | tipo `Lite3DTheme`; as cores vêm de `lite3dTheme` em `src/components/ui/tokens.ts` |
| `index.ts` | API pública usada pelos wrappers |

Wrappers React em `src/components/charts3d/*` só fazem `useEffect(create → setData → destroy)`; nada de cálculo.
`Chart3DShell` dá a todos os gráficos os botões Pausar/Girar, +, −, Centralizar, `role="img"` + `aria-label` e o
texto alternativo quando não há canvas 2D. O motor não importa nada da UI: cores entram pelo `theme`.
Página de demonstração: `/_3d` (só em desenvolvimento).

## Regras
- Raster do globo em resolução fixa (400 px) escalado; overlays vetoriais em resolução real (`devicePixelRatio ≤ 2`).
- O `asin`/`atan2` por pixel só depende da latitude da vista: `src/lib/lite3d/raster.ts` guarda esse cálculo e só o
  refaz quando a latitude muda. Girar (só longitude) é um deslocamento horizontal da textura, sem trigonometria.
  Não volte a calcular a trigonometria a cada frame: o frame girando passou de ~36 ms para ~8–13 ms
  (meta do e2e: < 25 ms). `raster.test.ts` compara o resultado com o algoritmo original.
- Frame médio < 16 ms no desktop; laço para quando o elemento não está visível.
- `?static=1` na URL congela tempo e rotação (para screenshots).
- Sem WebGL, sem rede (o mundo vem de `/world/countries-110m.json` servido pelo próprio app).
- Acessibilidade: `role="img"` + `aria-label` com resumo; tabela equivalente ao lado.

## Testes obrigatórios ao mexer aqui
`pnpm vitest src/lib/lite3d` (matemática e colisão) e `pnpm test:visual --grep 3d` (pixels e screenshot).
