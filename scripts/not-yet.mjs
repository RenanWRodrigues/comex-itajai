// Placeholder for scripts whose implementation arrives in a later build prompt.
// Fails loudly so nobody mistakes a no-op for a successful run.
const [, , script = '?', prompt = '?'] = process.argv;
console.error(`"pnpm ${script}" ainda não existe: será implementado no prompt ${prompt} (veja prompts/).`);
process.exit(1);
