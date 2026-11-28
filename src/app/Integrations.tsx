'use client';

import { useEffect, useState } from 'react';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { fmtDate } from '@/domain/format';
import styles from './tower.module.css';

type HealthSource = { source: string; status: 'ok' | 'late' | 'never'; last_success: string | null; sla: string };
type Health = { db: 'ok' | 'down'; sources: HealthSource[] };

type Item = { id: string; name: string; what: string; source?: string; fixed?: { tone: Dot; text: string } };
type Dot = 'ok' | 'late' | 'off';

/** What feeds each indicator (reference page "Integrações"), with live status from /api/health. */
const ITEMS: Item[] = [
  { id: 'comexstat', name: 'Comex Stat (MDIC)', what: 'Aberta e gratuita: volumes por país, NCM, UF e URF de Itajaí.', source: 'comexstat' },
  {
    id: 'antaq',
    name: 'ANTAQ',
    what: 'Dados abertos: atracações e tempos de espera por porto e terminal.',
    fixed: { tone: 'off', text: 'aguardando: o download da ANTAQ está fora do ar' },
  },
  { id: 'bcb', name: 'Banco Central · PTAX', what: 'Câmbio para converter demurrage e frete em reais.', source: 'bcb' },
  { id: 'siscomex', name: 'Portal Único Siscomex', what: 'DUIMP, DU-E e situação da carga da própria empresa. Exige certificado digital.', source: 'siscomex' },
  { id: 'csv', name: 'ERP / TMS e armadores', what: 'Bookings, ETA/ATA, entregas e faturas de demurrage (importação de CSV): base do OTIF, OTD e custos.', source: 'csv' },
];

function statusOf(item: Item, health: Health): { tone: Dot; text: string } {
  if (item.fixed) return item.fixed;
  const s = health.sources.find((x) => x.source === item.source);
  if (!s) return { tone: 'off', text: 'desligada: usando dados simulados' };
  if (s.status === 'ok') return { tone: 'ok', text: `em dia · última em ${fmtDate(s.last_success)}` };
  if (s.status === 'late') return { tone: 'late', text: `atrasada · última em ${fmtDate(s.last_success)} (prazo ${s.sla})` };
  return { tone: 'off', text: 'sem ingestão ainda' };
}

export function Integrations() {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ac = new AbortController();
    setFailed(false);
    fetch('/api/health', { signal: ac.signal })
      .then(async (r) => {
        const body = (await r.json()) as Health;
        if (!ac.signal.aborted) setHealth(body);
      })
      .catch(() => {
        if (!ac.signal.aborted) setFailed(true);
      });
    return () => ac.abort();
  }, [attempt]);

  if (failed) return <ErrorState message="Não foi possível consultar o estado das integrações." onRetry={() => setAttempt((a) => a + 1)} />;
  if (!health) return <Skeleton lines={5} label="Consultando as integrações…" />;
  if (health.db === 'down') return <ErrorState message="O banco de dados não respondeu." onRetry={() => setAttempt((a) => a + 1)} />;

  return (
    <ul className={styles.integ}>
      {ITEMS.map((it) => {
        const st = statusOf(it, health);
        return (
          <li key={it.id} data-integration={it.id} data-status={st.tone}>
            <span className={`${styles.dot} ${styles[st.tone]}`} aria-hidden="true" />
            <b>{it.name}</b>
            <small>
              <span className={styles.integStatus}>{st.text}.</span> {it.what}
            </small>
          </li>
        );
      })}
    </ul>
  );
}
