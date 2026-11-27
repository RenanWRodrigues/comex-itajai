/**
 * DUIMP general data → customs_declarations row (pure).
 * The Portal gives the registration instant, the consolidated channel and the current situation, but no instant
 * for the channel or the clearance. So `channel_at` / `released_at` are the moment the polling FIRST saw them
 * (`observedAt`), and are never moved afterwards (accuracy = the polling interval, ~30 min, for KPIs in days).
 */
import type { Channel, DeclarationRow, Instant } from '@/domain/types';
import type { DuimpConsulta } from './schema';

/** Situations that mean the goods were cleared (desembaraço). "Entrega antecipada" is NOT a clearance. */
export const RELEASED = new Set([
  'DESEMBARACADA_AGUARDANDO_PENDENCIA_TRIBUTOS_ESTADUAIS',
  'DESEMBARACADA_AGUARDANDO_ENTREGA_CARGA',
  'DESEMBARACADA_CARGA_ENTREGUE',
]);

/** "2026-11-10T09:30:00-0300" (Portal format 'yyyy-MM-dd'T'HH:mm:ssZ') → ISO 8601 with colon offset. */
export function portalInstant(v: string | null | undefined): Instant | null {
  if (!v) return null;
  const s = v.trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export type DuimpRow = DeclarationRow & { number: string };

export function mapDuimp(c: DuimpConsulta, prev: Pick<DeclarationRow, 'channel_at' | 'released_at' | 'registered_at'> | null, observedAt: Instant): DuimpRow {
  const canal = c.resultadoAnaliseRisco?.canalConsolidado ?? null;
  const channel = canal ? (canal.toLowerCase() as Channel) : null;
  const released = RELEASED.has(c.situacao?.situacaoDuimp ?? '');
  return {
    number: c.identificacao.numero,
    kind: 'DUIMP',
    registered_at: portalInstant(c.identificacao.dataRegistro) ?? prev?.registered_at ?? null,
    channel,
    channel_at: prev?.channel_at ?? (channel ? observedAt : null),
    released_at: prev?.released_at ?? (released ? observedAt : null),
  };
}
