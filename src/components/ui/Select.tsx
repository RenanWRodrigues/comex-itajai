'use client';

import { useId } from 'react';
import styles from './controls.module.css';

export type SelectOption = { value: string; label: string };

type Props = {
  label: string;
  options: readonly SelectOption[];
  value: string;
  onChange: (value: string) => void;
};

/** Native select with a visible label (16 px text avoids iOS zoom; ≥ 44 px target). */
export function Select({ label, options, value, onChange }: Props) {
  const id = useId();
  return (
    <label className={styles.field} htmlFor={id}>
      {label}
      <select id={id} className={styles.select} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
