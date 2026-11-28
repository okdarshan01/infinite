import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './overlay.module.css';

export function Tooltip({
  text,
  children,
}: {
  text: string;
  children: (descriptionId: string) => ReactNode;
}) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  return (
    <span
      className={styles.tooltipRoot}
      onPointerEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => {
        setFocused(true);
        setDismissed(false);
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDismissed(true);
      }}
    >
      {children(id)}
      <span
        className={styles.tooltip}
        role="tooltip"
        id={id}
        hidden={dismissed || (!hovered && !focused)}
      >
        {text}
      </span>
    </span>
  );
}
