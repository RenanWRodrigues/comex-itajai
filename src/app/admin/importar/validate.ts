/** Validation of each upload type (thin wrappers over src/domain/import/specs.ts, used by the page and tests). */
import { validateCsv, type ImportContext } from '@/domain/import/specs';

export const validateShipmentsCsv = async (csv: string, ctx?: ImportContext) => validateCsv('embarques', csv, ctx);
export const validateContainersCsv = async (csv: string, ctx?: ImportContext) => validateCsv('conteineres', csv, ctx);
export const validateEventsCsv = async (csv: string, ctx?: ImportContext) => validateCsv('eventos', csv, ctx);
export const validateInvoicesCsv = async (csv: string, ctx?: ImportContext) => validateCsv('faturas', csv, ctx);
