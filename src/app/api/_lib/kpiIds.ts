/** `ids=otif,otd,…` of /api/kpis → known KPI ids, deduplicated, in the order asked (absent = all). */
import { isKpiId, kpiIds, type KpiId } from '@/domain/kpis/registry';
import { ApiError } from './http';

export function parseIds(raw: string | undefined): KpiId[] {
  if (!raw) return [...kpiIds];
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))];
  const unknown = ids.filter((id) => !isKpiId(id));
  if (unknown.length) throw new ApiError(400, `Indicador desconhecido: ${unknown.slice(0, 3).join(', ')}.`);
  if (!ids.length) throw new ApiError(400, 'Informe ao menos um indicador em ids.');
  return ids as KpiId[];
}
