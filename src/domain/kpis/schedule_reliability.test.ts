import { describe, expect, it } from 'vitest';
import { NOV, ship } from '../testing/builders';
import { compute, meta } from './schedule_reliability';

const ETA = '2026-11-05T10:00:00-03:00';

describe('schedule_reliability', () => {
  it('no prazo até 24 h depois do ETA inicial (S1, S2 e o limite exato)', () => {
    const rows = [
      ship({ eta_initial: ETA, ata: '2026-11-06T09:00:00-03:00' }), // S1: 23 h
      ship({ eta_initial: ETA, ata: '2026-11-06T11:00:00-03:00' }), // S2: 25 h
      ship({ eta_initial: ETA, ata: '2026-11-06T10:00:00-03:00' }), // exactly 24 h
      ship({ eta_initial: ETA, ata: '2026-11-04T10:00:00-03:00' }), // early
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0.75, n: 4, detail: { on_time: 3 } });
  });
  it('conta cada escala uma vez e usa o primeiro ETA informado', () => {
    const rows = [
      ship({ vessel_voyage: 'MSC X 123', eta_initial: '2026-11-06T10:00:00-03:00', ata: '2026-11-06T20:00:00-03:00' }),
      // Same call, but this booking kept an earlier first ETA: the call is late against it.
      ship({ vessel_voyage: 'MSC X 123', eta_initial: '2026-11-05T10:00:00-03:00', ata: '2026-11-06T20:00:00-03:00' }),
      ship({ vessel_voyage: 'MSC X 123', eta_initial: '2026-11-07T10:00:00-03:00', ata: '2026-11-06T20:00:00-03:00' }),
    ];
    expect(compute(rows, NOV)).toEqual({ value: 0, n: 1, detail: { on_time: 0 } });
  });
  it('filtra pela ATA no período e ignora quem não tem ETA ou ATA', () => {
    const rows = [
      ship({ eta_initial: ETA, ata: '2026-10-31T10:00:00-03:00' }),
      ship({ eta_initial: null, ata: '2026-11-06T09:00:00-03:00' }),
      ship({ eta_initial: ETA, ata: null }),
    ];
    expect(compute(rows, NOV).value).toBeNull();
  });
  it('tem meta de 85%', () => expect(meta).toMatchObject({ target: 0.85, refDate: 'ata' }));
});
