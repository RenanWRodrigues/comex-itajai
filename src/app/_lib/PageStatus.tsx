'use client';

import { ErrorState } from '@/components/ui/states';
import type { PageStatus } from './usePageData';
import styles from '../tower.module.css';

/** Live status line (announced) and the error/expired-session banners shared by the dashboard pages. */
export function PageStatusBanner({ status, onRetry }: { status: PageStatus; onRetry: () => void }) {
  return (
    <>
      <div className={styles.status} role="status" aria-live="polite">
        {status === 'loading' ? 'Atualizando os indicadores…' : ''}
      </div>
      {status === 'error' ? <ErrorState message="Não foi possível atualizar os dados agora. Os números abaixo são do filtro anterior." onRetry={onRetry} /> : null}
      {status === 'unauthorized' ? <ErrorState message="Sua sessão expirou. Recarregue a página para entrar de novo." /> : null}
    </>
  );
}
