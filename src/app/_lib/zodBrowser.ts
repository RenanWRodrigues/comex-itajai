/**
 * Import first in every client component that validates with Zod in the browser (today: the CSV import form).
 *
 * Zod 4 probes whether it may JIT-compile validators by running `new Function("")` inside a try. The error is
 * swallowed, but the production CSP (no 'unsafe-eval', src/lib/security/csp.ts) still reports a `script-src eval`
 * violation on every page that parses — found by the production sweep of prompt 20. `jitless` skips the probe (Zod's
 * documented switch for strict CSPs). Browser only: the server has no CSP and keeps the faster JIT validators.
 */
import { z } from 'zod';

if (typeof window !== 'undefined') z.config({ jitless: true });
