import styles from './SourceBadge.module.css';

export type SourceKind = 'live' | 'ref' | 'sim';

const text: Record<SourceKind, string> = { live: 'ao vivo', ref: 'referência', sim: 'exemplo' };
const title: Record<SourceKind, string> = {
  live: 'Dados das integrações, atualizados automaticamente',
  ref: 'Dados estáticos de referência',
  sim: 'Dados simulados para demonstração — não são dados reais da operação',
};

/** Data provenance seal. CLAUDE.md rule 6: simulated data is always marked "exemplo". */
export function SourceBadge({ kind }: { kind: SourceKind }) {
  return (
    <span className={`${styles.badge} ${styles[kind]}`} title={title[kind]} data-source={kind}>
      {text[kind]}
    </span>
  );
}
