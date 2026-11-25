// src/connectors/__SOURCE__/client.ts
import { createClient } from '@/lib/http/client';
import { __Schema__ } from './schema';

const http = createClient({
  baseUrl: process.env.__SOURCE_UPPER___BASE_URL ?? '__BASE_URL__',
  timeoutMs: 60_000,
  retry: { max: 5, minDelayMs: 10_000, on: [429, 502, 503, 504] },
  rateLimit: { requestsPerMinute: 20 },
});

export async function fetch__Thing__(params: __Params__) {
  const raw = await http.post('__PATH__', { json: params });
  return __Schema__.parse(raw);
}
