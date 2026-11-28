import { describe, expect, it } from 'vitest';
import { referenceRepo } from '@/db/repos/reference';
import { apiRequest, seededApiDb } from '../_lib/testing';
import type { RoutesResponse } from '@/db/queries/views';
import { GET } from './route';

const ctx = seededApiDb();

describe('/api/routes', () => {
  it('inclui pontos de passagem e coordenadas para cada porto', async () => {
    const res = await GET(apiRequest('/api/routes?period=180'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as RoutesResponse;
    expect(body.home.locode).toBe('BRITJ');
    expect(body.routes.length).toBeGreaterThan(0);
    const ports = new Map((await referenceRepo(ctx.db()).ports()).map((p) => [p.locode, p]));
    const seaRoutes = new Map((await referenceRepo(ctx.db()).routes()).map((r) => [r.port_locode, r]));
    for (const r of body.routes) {
      const p = ports.get(r.port)!;
      expect(r.path[0]).toEqual(body.home.coords);
      expect(r.path.at(-1)).toEqual([p.lon, p.lat]);
      expect(r.coords).toEqual([p.lon, p.lat]);
      expect(r.path).toHaveLength((seaRoutes.get(r.port)?.waypoints.length ?? 0) + 2);
      expect(['good', 'warn', 'bad', 'ref']).toContain(r.otd_tone);
      expect(r.name).toBeTruthy();
    }
    // Ordered by TEUs, most first.
    expect(body.routes.map((r) => r.teus)).toEqual([...body.routes.map((r) => r.teus)].sort((a, b) => b - a));
  });

  it('filtro de rota devolve só aquele porto', async () => {
    const all = (await (await GET(apiRequest('/api/routes?period=180'))).json()) as RoutesResponse;
    const port = all.routes[0]!.port;
    const one = (await (await GET(apiRequest(`/api/routes?period=180&route=${port}`))).json()) as RoutesResponse;
    expect(one.routes.map((r) => r.port)).toEqual([port]);
  });

  it('sem sessão 401; filtro inválido 400', async () => {
    expect((await GET(apiRequest('/api/routes', null))).status).toBe(401);
    expect((await GET(apiRequest('/api/routes?route=xx'))).status).toBe(400);
  });
});
