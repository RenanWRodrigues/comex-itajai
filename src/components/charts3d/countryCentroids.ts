/**
 * Approximate centroid [lon, lat] of trading partners by ISO 3166 alpha-3 (Comex Stat gives the ISO code via
 * ref_codes). Static geographic reference, used only to place arcs and columns on the partner globe; for countries
 * whose geometric centre is misleading (USA, Canada, Russia, Chile…) a point in the main economic area is used.
 * A country missing here still appears in the ranking and tables, just not on the globe.
 */
import type { LonLat } from '@/lib/lite3d';

export const COUNTRY_CENTROIDS: Readonly<Record<string, LonLat>> = {
  ARE: [54.3, 24.4], ARG: [-64.2, -34.6], AUS: [134.5, -25.7], AUT: [14.5, 47.6], BEL: [4.6, 50.6], BGD: [90.3, 23.7],
  BOL: [-64.7, -16.7], CAN: [-79.4, 45.0], CHE: [8.2, 46.8], CHL: [-70.7, -33.4], CHN: [112.0, 32.0], COL: [-74.1, 4.6],
  CRI: [-84.1, 9.9], CZE: [15.3, 49.8], DEU: [10.4, 51.1], DNK: [9.5, 56.0], DOM: [-70.2, 18.7], DZA: [3.0, 33.0],
  ECU: [-78.5, -1.6], EGY: [30.8, 26.8], ESP: [-3.7, 40.4], FIN: [25.7, 61.9], FRA: [2.3, 46.6], GBR: [-1.5, 52.5],
  GHA: [-1.0, 7.9], GRC: [22.0, 39.1], GTM: [-90.3, 15.6], HKG: [114.2, 22.3], HUN: [19.4, 47.2], IDN: [113.9, -0.8],
  IND: [78.9, 21.1], IRL: [-8.2, 53.4], IRN: [53.7, 32.4], IRQ: [43.7, 33.2], ISR: [34.9, 31.5], ITA: [12.6, 42.8],
  JPN: [138.3, 36.2], KOR: [127.8, 36.4], KWT: [47.5, 29.3], LBN: [35.9, 33.9], LKA: [80.8, 7.9], MAR: [-7.1, 31.8],
  MEX: [-102.6, 23.6], MYS: [102.0, 4.2], NGA: [8.7, 9.1], NLD: [5.3, 52.1], NOR: [8.5, 60.5], NZL: [174.9, -40.9],
  OMN: [55.9, 21.5], PAK: [69.3, 30.4], PAN: [-80.8, 8.5], PER: [-75.0, -9.2], PHL: [122.9, 12.9], POL: [19.1, 51.9],
  PRT: [-8.2, 39.4], PRY: [-58.4, -23.4], QAT: [51.2, 25.4], ROU: [24.9, 45.9], RUS: [37.6, 55.8], SAU: [45.1, 23.9],
  SEN: [-14.5, 14.5], SGP: [103.8, 1.35], SWE: [18.6, 60.1], THA: [100.9, 15.9], TUN: [9.5, 33.9], TUR: [35.2, 39.0],
  TWN: [121.0, 23.7], UKR: [31.2, 48.4], URY: [-56.0, -32.5], USA: [-90.0, 38.0], VEN: [-66.6, 6.4], VNM: [106.0, 16.0],
  ZAF: [24.9, -29.0], AGO: [17.9, -11.2], BHR: [50.6, 26.0], BLR: [27.9, 53.7], CMR: [12.4, 7.4], CIV: [-5.5, 7.5],
  CUB: [-79.5, 21.5], HND: [-86.2, 15.2], HRV: [15.2, 45.1], JAM: [-77.3, 18.1], JOR: [36.2, 30.6], KEN: [37.9, -0.02],
  KAZ: [66.9, 48.0], LUX: [6.1, 49.8], MOZ: [35.5, -18.7], NIC: [-85.2, 12.9], SLV: [-88.9, 13.8], SVK: [19.7, 48.7],
  SVN: [14.9, 46.2], TTO: [-61.2, 10.7], UZB: [64.6, 41.4], LTU: [23.9, 55.2], LVA: [24.6, 56.9], EST: [25.0, 58.6],
};

/** Origin of the arcs: Santos for Brazil as a whole, Itajaí for SC, the URF and the municipalities. */
export const SANTOS: LonLat = [-46.33, -23.96];
export const ITAJAI: LonLat = [-48.66, -26.9];
