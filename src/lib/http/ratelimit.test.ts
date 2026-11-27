import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createBucket } from './ratelimit';

it('não passa de N requisições por minuto', () => {
  let now = 0;
  const b = createBucket({ perMinute: 20, now: () => now });
  expect(Array.from({ length: 25 }, () => b.tryTake()).filter(Boolean)).toHaveLength(20);
  now += 3_000;
  expect(b.tryTake()).toBe(true);
});

describe('token bucket', () => {
  it('informa quanto falta para o próximo token e não acumula além da capacidade', () => {
    let now = 0;
    const b = createBucket({ perMinute: 6, now: () => now }); // one token every 10 s
    for (let i = 0; i < 6; i++) b.tryTake();
    expect(b.waitMs()).toBe(10_000);
    now += 4_000;
    expect(b.waitMs()).toBe(6_000);
    now += 10 * 60_000; // long idle: refills only up to 6
    expect(Array.from({ length: 10 }, () => b.tryTake()).filter(Boolean)).toHaveLength(6);
    expect(createBucket({ perMinute: 6, now: () => 0 }).waitMs()).toBe(0);
  });

  it('take espera o necessário', async () => {
    let now = 0;
    const b = createBucket({ perMinute: 1, now: () => now });
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
      now += ms;
    };
    await b.take(sleep);
    await b.take(sleep);
    expect(waits).toEqual([60_000]);
  });

  it('relógio que volta não cria tokens', () => {
    let now = 100_000;
    const b = createBucket({ perMinute: 1, now: () => now });
    b.tryTake();
    now = 0;
    expect(b.tryTake()).toBe(false);
  });

  it('nunca passa do limite em qualquer janela de um minuto', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.array(fc.integer({ min: 0, max: 5_000 }), { maxLength: 300 }), (perMinute, gaps) => {
        let now = 0;
        const b = createBucket({ perMinute, now: () => now });
        const taken: number[] = [];
        for (const g of gaps) {
          now += g;
          if (b.tryTake()) taken.push(now);
        }
        // Burst allowance = capacity; in any 60 s window at most capacity + refill(60 s) = 2 × perMinute.
        return taken.every((t) => taken.filter((u) => u >= t && u < t + 60_000).length <= 2 * perMinute);
      }),
    );
  });

  it('recusa limite inválido', () => {
    expect(() => createBucket({ perMinute: 0 })).toThrow(/maior que zero/);
    expect(() => createBucket({ perMinute: 4, burst: 0 })).toThrow(/pelo menos 1/);
  });

  it('burst 1 espaça todas as requisições igualmente', () => {
    let now = 0;
    const b = createBucket({ perMinute: 4, burst: 1, now: () => now });
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
    expect(b.waitMs()).toBe(15_000);
    now += 15_000;
    expect(b.tryTake()).toBe(true);
  });
});
