/**
 * Fixed demonstration data for /_3d (marked "exemplo"). Ports, coordinates and sea-lane waypoints are real
 * (copied from the prototype's PORTS object — CLAUDE.md rule 6 allows real ports); carriers are generic.
 */
import type { LonLat } from '@/lib/lite3d';

export const ITAJAI: LonLat = [-48.66, -26.9];

type Port = { name: string; locode: string; c: LonLat; transit: number; via: LonLat[]; teus: number; otd: number };

export const PORTS: Port[] = [
  { name: 'Xangai', locode: 'CNSHA', c: [121.5, 31.2], transit: 38, teus: 309, otd: 0.81, via: [[-30, -36], [18.5, -36.5], [60, -25], [95, -5], [103.8, 1.3], [112, 12], [123, 26]] },
  { name: 'Ningbo', locode: 'CNNGB', c: [121.85, 29.87], transit: 37, teus: 201, otd: 0.81, via: [[-30, -36], [18.5, -36.5], [60, -25], [95, -5], [103.8, 1.3], [112, 12], [123, 25]] },
  { name: 'Busan', locode: 'KRPUS', c: [129.04, 35.1], transit: 40, teus: 74, otd: 0.86, via: [[-30, -36], [18.5, -36.5], [60, -25], [95, -5], [103.8, 1.3], [114, 14], [126, 28]] },
  { name: 'Singapura', locode: 'SGSIN', c: [103.8, 1.26], transit: 31, teus: 81, otd: 0.79, via: [[-30, -36], [18.5, -36.5], [60, -25], [95, -5]] },
  { name: 'Roterdã', locode: 'NLRTM', c: [4.1, 51.95], transit: 22, teus: 177, otd: 0.85, via: [[-35, -15], [-27, 10], [-15, 30], [-10, 43], [-5, 48.5]] },
  { name: 'Hamburgo', locode: 'DEHAM', c: [9.97, 53.54], transit: 24, teus: 105, otd: 0.72, via: [[-35, -15], [-27, 10], [-15, 30], [-10, 43], [-5, 48.5], [3, 52], [7.5, 54]] },
  { name: 'Antuérpia', locode: 'BEANR', c: [4.4, 51.23], transit: 22, teus: 83, otd: 0.89, via: [[-35, -15], [-27, 10], [-15, 30], [-10, 43], [-5, 48.5], [2, 51.3]] },
  { name: 'Houston', locode: 'USHOU', c: [-95.0, 29.6], transit: 24, teus: 96, otd: 0.72, via: [[-34, -6], [-50, 10], [-66, 17], [-80, 22], [-88, 25]] },
  { name: 'Savannah', locode: 'USSAV', c: [-81.1, 32.08], transit: 20, teus: 66, otd: 0.75, via: [[-34, -6], [-50, 10], [-68, 24], [-79, 31]] },
  { name: 'Cartagena', locode: 'COCTG', c: [-75.5, 10.4], transit: 14, teus: 54, otd: 0.83, via: [[-34, -6], [-50, 10], [-64, 13]] },
  { name: 'Manzanillo', locode: 'MXZLO', c: [-104.3, 19.05], transit: 28, teus: 41, otd: 0.62, via: [[-34, -6], [-50, 10], [-64, 13], [-79.9, 9.4], [-79.5, 7.5], [-92, 13]] },
  { name: 'Durban', locode: 'ZADUR', c: [31.03, -29.87], transit: 15, teus: 38, otd: 0.92, via: [[-25, -32], [10, -36.5], [20, -36.5]] },
  { name: 'Buenos Aires', locode: 'ARBUE', c: [-58.37, -34.6], transit: 4, teus: 52, otd: 0.96, via: [[-47, -31], [-53, -35.5]] },
];

export const CARRIERS = ['Armador A', 'Armador B', 'Armador C', 'Armador D', 'Armador E', 'Armador F'];
export const MONTHS = ['jun', 'jul', 'ago', 'set', 'out', 'nov'];

/** Demurrage in US$ thousand, carrier × month (deterministic shape: C and E costlier, rising towards November). */
export const DEMURRAGE: number[][] = CARRIERS.map((_, i) =>
  MONTHS.map((__, j) => Math.round((2 + ((i * 7 + j * 3) % 5) + [0.5, 1, 3.5, 0.8, 3, 1.5][i]! * (1 + j / 5)) * 10) / 10),
);

export const STAGES = ['Trânsito', 'Espera', 'Descarga', 'Registro', 'Parametrização', 'Liberação', 'Retirada', 'Entrega'];
export const WEEKS = Array.from({ length: 10 }, (_, k) => `S${k + 38}`);

/** Mean days per stage (rows) × week (columns); clearance swells mid-period. */
export const STAGE_DAYS: number[][] = STAGES.map((_, s) =>
  WEEKS.map((__, w) => {
    const base = [30, 1.2, 1, 0.8, 0.6, 1.4, 1.1, 1.5][s]!;
    const bump = s >= 4 && s <= 5 ? 1.6 * Math.exp(-((w - 5) ** 2) / 4) : 0;
    return Math.round((base / (s === 0 ? 10 : 1) + bump + ((s * 3 + w) % 4) * 0.15) * 10) / 10;
  }),
);
