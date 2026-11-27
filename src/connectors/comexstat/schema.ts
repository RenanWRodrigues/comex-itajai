/**
 * Zod schemas of the raw Comex Stat responses, written from recorded fixtures (tests/fixtures/comexstat).
 * Formats observed on the real API (2026-11):
 * - queries (/general, /cities): { data: { list: [row…] } }, metrics as numeric strings;
 * - filter values (/general/filters/{f}): { data: [[{ id, text }…]] } — a list nested in a list;
 * - auxiliary tables (/tables/ways, /tables/uf, /tables/cities): { data: [ … ] };
 *   /tables/countries: { data: { list: [ … ] } }; /tables/countries/{id}: { data: { coPaisIsoa3 … } }.
 * Rows only list the columns that were asked in `details`, so every dimension is optional.
 */
import { z } from 'zod';

const envelope = <T extends z.ZodType>(data: T) =>
  z.object({ data, success: z.boolean().optional(), message: z.string().nullable().optional() });

/** Metrics come as strings ("123456"); accept numbers too, so a format tweak does not break ingestion. */
const metric = z.union([z.string(), z.number()]).nullable().optional();
const text = z.string().nullable().optional();

export const GeneralRow = z
  .object({
    year: z.string(),
    monthNumber: text,
    country: text,
    state: text,
    urf: text,
    via: text,
    headingCode: text,
    heading: text,
    ncm: text,
    noMunMinsgUf: text, // /cities: "Itajaí - SC"
    metricFOB: metric,
    metricKG: metric,
    metricFreight: metric,
    metricInsurance: metric,
    metricCIF: metric,
  })
  .catchall(z.unknown());
export type GeneralRow = z.infer<typeof GeneralRow>;

export const GeneralResponse = envelope(z.object({ list: z.array(GeneralRow) }));
export type GeneralResponse = z.infer<typeof GeneralResponse>;

export const DatesUpdatedResponse = envelope(
  z.object({ updated: z.string(), year: z.union([z.string(), z.number()]), monthNumber: z.union([z.string(), z.number()]) }),
);

const IdText = z.object({ id: z.union([z.string(), z.number()]).transform(String), text: z.string() }).catchall(z.unknown());
export type IdText = z.infer<typeof IdText>;

/** Filter values come nested ([[…]]); flatten them. Accept a flat list or { list } too. */
export const FilterValuesResponse = envelope(
  z.union([z.array(z.array(IdText)), z.array(IdText), z.object({ list: z.array(IdText) })]),
).transform((r) => (Array.isArray(r.data) ? (r.data.flat() as IdText[]) : r.data.list));

export const ListResponse = envelope(z.object({ list: z.array(z.object({ filter: z.string(), text: z.string() }).catchall(z.unknown())) }));
export const MetricsResponse = envelope(
  z.object({ list: z.array(z.object({ id: z.string(), text: z.string() }).catchall(z.unknown())) }),
);

export const CountriesTable = envelope(z.object({ list: z.array(IdText) }));
export const CountryDetail = envelope(
  z.object({ id: z.union([z.string(), z.number()]).transform(String), country: z.string(), coPaisIsoa3: z.string().nullable().optional() }).catchall(z.unknown()),
);
export const WaysTable = envelope(z.array(IdText));
export const UfTable = envelope(z.array(IdText.extend({ uf: z.string() })));
export const CitiesTable = envelope(z.array(IdText.extend({ noMunMin: z.string().optional() })));
