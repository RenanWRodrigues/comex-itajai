// pnpm test:perf [--skip-build] — Lighthouse CI on the production build (prompt 20).
// 1. `next build` (unless --skip-build and a build exists)
// 2. throwaway PGlite in .data/lhci: migrations + simulation + a viewer session (scripts/perf-session.ts)
// 3. `next start` on LHCI_PORT (3100) with that database
// 4. `lhci collect` + `lhci assert` (lighthouserc.js) + page JS budget (< 250 KB gzip, from the same reports)
// Browser: CHROME_PATH, an installed Google Chrome or Playwright's Chromium (see chromePath).
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import lhciConfig from '../lighthouserc.js';

const PORT = process.env.LHCI_PORT ?? '3100';
const PAGES = lhciConfig.ci.collect.url.map((u) => new URL(u).pathname);
const DB_DIR = '.data/lhci';
const JS_BUDGET = 250 * 1024; // gzip (transfer size)
const shell = process.platform === 'win32';

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell, env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} saiu com ${r.status}`);
}

async function waitFor(url, ms = 120_000) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    if (Date.now() > end) throw new Error(`${url} não respondeu em ${ms / 1000} s`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Sum of the gzip size of the scripts each page loaded (Lighthouse network-requests audit). */
function jsBudget(dir) {
  const fails = [];
  for (const f of readdirSync(dir).filter((n) => /^lhr-.*\.json$/.test(n))) {
    const lhr = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const items = lhr.audits['network-requests']?.details?.items ?? [];
    const bytes = items.filter((i) => i.resourceType === 'Script').reduce((a, i) => a + (i.transferSize ?? 0), 0);
    const kb = (bytes / 1024).toFixed(0);
    const ok = bytes > 0 && bytes < JS_BUDGET;
    console.log(`${ok ? 'ok  ' : 'FORA'} JS ${kb} KB gzip  ${new URL(lhr.finalDisplayedUrl).pathname}`);
    if (!ok) fails.push(lhr.finalDisplayedUrl);
  }
  return fails;
}

/**
 * CHROME_PATH if set; else an installed Google Chrome (chrome-launcher could not attach to Playwright's Chromium on
 * Windows: "waiting for dynamic debugging port"); else Playwright's Chromium (Linux/CI).
 */
function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const installed = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p));
  return installed ?? chromium.executablePath();
}

const skipBuild = process.argv.includes('--skip-build') && existsSync('.next/BUILD_ID');
if (!skipBuild) run('pnpm', ['build']);

rmSync(DB_DIR, { recursive: true, force: true });
const env = { DATABASE_URL: `pglite://${DB_DIR}`, NODE_ENV: 'production' };
const session = spawnSync('pnpm', ['exec', 'tsx', 'scripts/perf-session.ts'], { shell, env: { ...process.env, ...env }, encoding: 'utf8' });
const cookie = session.stdout.trim().split(/\s+/).pop();
if (session.status !== 0 || !/^[0-9a-f]{64}$/.test(cookie ?? '')) {
  console.error(session.stderr);
  throw new Error('não foi possível preparar o banco do Lighthouse');
}

// AUTH_SECRET: a throwaway one, so Auth.js boots in production mode (this server never sends e-mails).
const server = spawn('pnpm', ['exec', 'next', 'start', '-p', PORT], {
  shell,
  stdio: 'inherit',
  env: { ...process.env, ...env, AUTH_SECRET: randomBytes(32).toString('hex'), ALLOWED_EMAIL_DOMAINS: 'exemplo.dev' },
});
let code = 0;
try {
  await waitFor(`http://localhost:${PORT}/api/health`);
  rmSync('.lighthouseci', { recursive: true, force: true });
  const lhciEnv = { LHCI_COOKIE: cookie, LHCI_PORT: PORT, CHROME_PATH: chromePath() };
  // One page at a time, up to 3 tries: a lost trace (NO_NAVSTART) on a busy machine must not sink the whole batch.
  for (const url of PAGES.map((p) => `http://localhost:${PORT}${p}`)) {
    for (let attempt = 1; ; attempt++) {
      try {
        run('pnpm', ['exec', 'lhci', 'collect', `--url=${url}`, '--additive'], lhciEnv);
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        console.warn(`Lighthouse falhou em ${url} (tentativa ${attempt}); tentando de novo.`);
      }
    }
  }
  const fails = jsBudget('.lighthouseci');
  try {
    run('pnpm', ['exec', 'lhci', 'assert'], lhciEnv);
  } catch {
    code = 1;
  }
  run('pnpm', ['exec', 'lhci', 'upload'], lhciEnv);
  if (fails.length) {
    console.error(`JS acima de ${JS_BUDGET / 1024} KB gzip: ${fails.join(', ')}`);
    code = 1;
  }
} finally {
  if (shell) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill('SIGTERM');
}
process.exit(code);
