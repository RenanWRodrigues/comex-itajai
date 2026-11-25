// Copies the world map (world-atlas, Natural Earth 110m, public domain) into public/ so the globe is served by
// the app itself and works without external network (skill motor-3d). Runs on `pnpm install` (postinstall).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const src = require.resolve('world-atlas/countries-110m.json');
mkdirSync('public/world', { recursive: true });
copyFileSync(src, 'public/world/countries-110m.json');
