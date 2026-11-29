import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Pill } from '@/components/ui/Pill';
import type { Tone } from '@/components/ui/tokens';
import { getDb } from '@/db/app';
import { fontesData } from '@/db/queries/fontes';
import { fmtDate, fmtInt } from '@/domain/format';
import { requireUser } from '@/lib/auth/server';
import { appNow } from '@/lib/clock';
import { RunNow } from './RunNow';
import styles from './fontes.module.css';

export const metadata = { title: 'Fontes e integrações · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

const STATUS: Record<'ok' | 'late' | 'never', { label: string; tone: Tone }> = {
  ok: { label: 'em dia', tone: 'good' },
  late: { label: 'atrasada', tone: 'bad' },
  never: { label: 'sem ingestão ainda', tone: 'ref' },
};
const RUN: Record<'running' | 'ok' | 'error', string> = { running: 'em andamento', ok: 'concluída', error: 'com erro' };
const when = (iso: string | null) =>
  iso ? `${fmtDate(iso)} ${new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}` : '—';

/** Sources and integrations (prompt 19): freshness against the SLA, last runs, errors and quality issues. */
export default async function FontesPage() {
  const user = await requireUser('/fontes');
  const now = appNow();
  const fontes = await fontesData(await getDb(), now);
  const late = fontes.filter((f) => f.freshness.status === 'late');
  const count = `${late.length} fonte${late.length > 1 ? 's' : ''}`;
  const headline = late.length ? `${count} atrasada${late.length > 1 ? 's' : ''}: ${late.map((f) => f.name).join(', ')}` : 'Nenhuma fonte atrasada';
  return (
    <DashboardShell
      section="Fontes e integrações"
      subtitle="Frescor de cada fonte, últimas execuções e qualidade dos dados"
      headline={headline}
      highlight={late.length ? count : 'Nenhuma'}
      lede="Cada fonte tem um prazo (SLA) para a última ingestão com sucesso. Erros aparecem mascarados: sem tokens, CNPJ ou números de declaração."
      updated={`Consultado em ${when(now.toISOString())}`}
    >
      <div className={styles.grid}>
        {fontes.map((f) => {
          const st = STATUS[f.freshness.status];
          return (
            <Card key={f.source} title={f.name} subtitle={`SLA ${f.sla}`}>
              <div className={styles.card} data-source={f.source} data-status={f.freshness.status}>
                <p className={styles.status}>
                  <Pill tone={st.tone}>{st.label}</Pill>{' '}
                  <span>{f.freshness.status === 'never' ? 'nenhuma ingestão concluída com sucesso' : `última com sucesso em ${when(f.freshness.lastSuccess)}`}</span>
                </p>
                {f.freshness.status === 'late' && f.freshness.deadline ? (
                  <p className={styles.late}>
                    Prazo vencido em {when(f.freshness.deadline)} (SLA {f.sla}).
                  </p>
                ) : null}
                {f.note ? <p className={styles.note}>{f.note}</p> : null}
                <dl className={styles.facts}>
                  <div>
                    <dt>Última execução</dt>
                    <dd>{f.last_run ? `${when(f.last_run.started_at)} · ${RUN[f.last_run.status]}` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Linhas</dt>
                    <dd>{f.last_run ? fmtInt(f.last_run.rows) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Problemas de qualidade abertos</dt>
                    <dd>{fmtInt(f.issues_open)}</dd>
                  </div>
                </dl>
                {f.errors.length ? (
                  <details className={styles.details}>
                    <summary>Últimos erros ({f.errors.length})</summary>
                    <ul>
                      {f.errors.map((e) => (
                        <li key={e.started_at}>
                          <b>{when(e.started_at)}</b> {e.error ?? 'erro sem mensagem'}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {f.issues.length ? (
                  <details className={styles.details}>
                    <summary>Problemas de qualidade ({f.issues_open})</summary>
                    <ul>
                      {f.issues.map((i, k) => (
                        <li key={k}>
                          <Pill tone={i.severity === 'error' ? 'bad' : 'warn'}>{i.severity === 'error' ? 'erro' : 'aviso'}</Pill> {i.message}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {user.role === 'admin' && f.task ? <RunNow task={f.task} name={f.name} /> : null}
              </div>
            </Card>
          );
        })}
      </div>
    </DashboardShell>
  );
}
