/**
 * Ports of the prototype (design-reference/comex-itajai-3d.html, object PORTS) with their UN/LOCODE.
 * Real ports and coordinates are allowed (CLAUDE.md rule 6); carriers and terminals are not.
 */
export type PortSeed = { locode: string; name: string; lat: number; lon: number; country_iso3: string };

export const HOME: PortSeed[] = [
  { locode: 'BRITJ', name: 'Itajaí', lat: -26.9, lon: -48.66, country_iso3: 'BRA' },
  { locode: 'BRNVT', name: 'Navegantes', lat: -26.89, lon: -48.65, country_iso3: 'BRA' },
];

export const FOREIGN: PortSeed[] = [
  { locode: 'CNSHA', name: 'Xangai', lat: 31.2, lon: 121.5, country_iso3: 'CHN' },
  { locode: 'CNNGB', name: 'Ningbo', lat: 29.87, lon: 121.85, country_iso3: 'CHN' },
  { locode: 'KRPUS', name: 'Busan', lat: 35.1, lon: 129.04, country_iso3: 'KOR' },
  { locode: 'SGSIN', name: 'Singapura', lat: 1.26, lon: 103.8, country_iso3: 'SGP' },
  { locode: 'NLRTM', name: 'Roterdã', lat: 51.95, lon: 4.1, country_iso3: 'NLD' },
  { locode: 'DEHAM', name: 'Hamburgo', lat: 53.54, lon: 9.97, country_iso3: 'DEU' },
  { locode: 'BEANR', name: 'Antuérpia', lat: 51.23, lon: 4.4, country_iso3: 'BEL' },
  { locode: 'USHOU', name: 'Houston', lat: 29.6, lon: -95.0, country_iso3: 'USA' },
  { locode: 'USSAV', name: 'Savannah', lat: 32.08, lon: -81.1, country_iso3: 'USA' },
  { locode: 'COCTG', name: 'Cartagena', lat: 10.4, lon: -75.5, country_iso3: 'COL' },
  { locode: 'MXZLO', name: 'Manzanillo', lat: 19.05, lon: -104.3, country_iso3: 'MEX' },
  { locode: 'ZADUR', name: 'Durban', lat: -29.87, lon: 31.03, country_iso3: 'ZAF' },
  { locode: 'ARBUE', name: 'Buenos Aires', lat: -34.6, lon: -58.37, country_iso3: 'ARG' },
];

export const PORTS: PortSeed[] = [...HOME, ...FOREIGN];

export const portByLocode = (locode: string): PortSeed | undefined => PORTS.find((p) => p.locode === locode);
