'use client';

import { useActionState } from 'react';
import controls from '@/components/ui/controls.module.css';
import { runNow } from './actions';
import styles from './fontes.module.css';

/** Admin-only button (rendered only for admins; the action checks the role again). */
export function RunNow({ task, name }: { task: string; name: string }) {
  const [result, action, pending] = useActionState(runNow, null);
  return (
    <form action={action} className={styles.run}>
      <input type="hidden" name="task" value={task} />
      <button type="submit" className={controls.button} disabled={pending} aria-label={`Rodar agora: ${name}`}>
        {pending ? 'Disparando…' : 'Rodar agora'}
      </button>
      <span role="status" className={result ? (result.ok ? styles.ok : styles.fail) : undefined}>
        {result?.message ?? ''}
      </span>
    </form>
  );
}
