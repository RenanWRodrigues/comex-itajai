// Runs the Playwright "visual" project on Linux so screenshot baselines are identical locally and in CI
// (font rendering differs between Windows/macOS and Linux, which would make every comparison fail).
//   pnpm test:visual                       compare against committed baselines
//   pnpm test:visual --update-snapshots    regenerate baselines (justify in the PR)
// On Linux (CI runs inside the same Playwright image) it calls Playwright directly; elsewhere it uses Docker.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const extra = process.argv.slice(2);
const playwrightArgs = ['playwright', 'test', '--project=visual', '--pass-with-no-tests', ...extra];

function run(cmd, args) {
  // No shell: docker.exe is a real executable, and a shell would split the quoted `bash -c` command on spaces.
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.error) {
    console.error(r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}

if (process.platform === 'linux') run('pnpm', ['exec', ...playwrightArgs]);

const { version } = JSON.parse(readFileSync('node_modules/@playwright/test/package.json', 'utf8'));
// The Playwright image ships Node without corepack, so install the pnpm pinned in package.json.
const pnpmVersion = JSON.parse(readFileSync('package.json', 'utf8')).packageManager.replace(/^pnpm@/, '');
const image = `mcr.microsoft.com/playwright:v${version}-noble`;

const probe = spawnSync('docker', ['info', '--format', '{{.OSType}}'], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error(
    'O teste visual roda em Linux via Docker, mas o Docker não respondeu. Abra o Docker Desktop e tente de novo.',
  );
  process.exit(1);
}

const work = '/work';
run('docker', [
  'run',
  '--rm',
  '--ipc=host',
  '-e',
  'CI=1',
  '-e',
  'TZ=America/Sao_Paulo',
  '-e',
  'NEXT_TELEMETRY_DISABLED=1',
  '-v',
  `${process.cwd()}:${work}`,
  // Keep the container's Linux node_modules/.next apart from the host's Windows ones.
  '-v',
  `${work}/node_modules`,
  '-v',
  `${work}/.next`,
  '-w',
  work,
  image,
  'bash',
  '-c',
  `npm install -g pnpm@${pnpmVersion} --silent && pnpm install --frozen-lockfile --reporter=silent --store-dir /tmp/pnpm-store && pnpm exec ${playwrightArgs.map((a) => `'${a}'`).join(' ')}`,
]);
