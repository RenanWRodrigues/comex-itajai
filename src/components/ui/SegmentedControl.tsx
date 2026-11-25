'use client';

import styles from './controls.module.css';

export type SegmentOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  /** Accessible name of the group, e.g. "Fluxo". */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Toggle-button group (aria-pressed), as in the prototype's filter bar. Targets are ≥ 44 px tall. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className={styles.seg}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          className={styles.segButton}
          onClick={() => {
            if (o.value !== value) onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
