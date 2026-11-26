/**
 * Sea routes from Itajaí with waypoints over the ocean (prototype object PORTS: `via` and contracted transit `t`).
 * Waypoints are [lon, lat]. The full path for the globe is [Itajaí, ...waypoints, port].
 */
import { portByLocode } from './ports';

export type RouteSeed = { id: string; port_locode: string; contract_transit_days: number; waypoints: [number, number][] };

const ASIA_CAPE: [number, number][] = [
  [-30, -36],
  [18.5, -36.5],
  [60, -25],
  [95, -5],
];
const EUROPE: [number, number][] = [
  [-35, -15],
  [-27, 10],
  [-15, 30],
  [-10, 43],
  [-5, 48.5],
];
const CARIBBEAN: [number, number][] = [
  [-34, -6],
  [-50, 10],
];

export const ROUTES: RouteSeed[] = [
  { id: 'ITJ-CNSHA', port_locode: 'CNSHA', contract_transit_days: 38, waypoints: [...ASIA_CAPE, [103.8, 1.3], [112, 12], [123, 26]] },
  { id: 'ITJ-CNNGB', port_locode: 'CNNGB', contract_transit_days: 37, waypoints: [...ASIA_CAPE, [103.8, 1.3], [112, 12], [123, 25]] },
  { id: 'ITJ-KRPUS', port_locode: 'KRPUS', contract_transit_days: 40, waypoints: [...ASIA_CAPE, [103.8, 1.3], [114, 14], [126, 28]] },
  { id: 'ITJ-SGSIN', port_locode: 'SGSIN', contract_transit_days: 31, waypoints: [...ASIA_CAPE] },
  { id: 'ITJ-NLRTM', port_locode: 'NLRTM', contract_transit_days: 22, waypoints: [...EUROPE] },
  { id: 'ITJ-DEHAM', port_locode: 'DEHAM', contract_transit_days: 24, waypoints: [...EUROPE, [3, 52], [7.5, 54]] },
  { id: 'ITJ-BEANR', port_locode: 'BEANR', contract_transit_days: 22, waypoints: [...EUROPE, [2, 51.3]] },
  { id: 'ITJ-USHOU', port_locode: 'USHOU', contract_transit_days: 24, waypoints: [...CARIBBEAN, [-66, 17], [-80, 22], [-88, 25]] },
  { id: 'ITJ-USSAV', port_locode: 'USSAV', contract_transit_days: 20, waypoints: [...CARIBBEAN, [-68, 24], [-79, 31]] },
  { id: 'ITJ-COCTG', port_locode: 'COCTG', contract_transit_days: 14, waypoints: [...CARIBBEAN, [-64, 13]] },
  {
    id: 'ITJ-MXZLO',
    port_locode: 'MXZLO',
    contract_transit_days: 28,
    waypoints: [...CARIBBEAN, [-64, 13], [-79.9, 9.4], [-79.5, 7.5], [-92, 13]],
  },
  { id: 'ITJ-ZADUR', port_locode: 'ZADUR', contract_transit_days: 15, waypoints: [[-25, -32], [10, -36.5], [20, -36.5]] },
  { id: 'ITJ-ARBUE', port_locode: 'ARBUE', contract_transit_days: 4, waypoints: [[-47, -31], [-53, -35.5]] },
];

export const routeByPort = (locode: string): RouteSeed | undefined => ROUTES.find((r) => r.port_locode === locode);

/** Itajaí → waypoints → port, ready for the globe. */
export function routePath(route: RouteSeed): [number, number][] {
  const home = portByLocode('BRITJ')!;
  const port = portByLocode(route.port_locode)!;
  return [[home.lon, home.lat], ...route.waypoints, [port.lon, port.lat]];
}
