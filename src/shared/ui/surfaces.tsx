import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import styles from './surfaces.module.css';

export function Card({
  children,
  selected,
  loading,
  unavailable,
  className,
  ...props
}: ComponentPropsWithoutRef<'div'> & {
  selected?: boolean;
  loading?: boolean;
  unavailable?: boolean;
}) {
  return (
    <div
      {...props}
      className={[styles.card, className].filter(Boolean).join(' ')}
      data-selected={selected || undefined}
      data-unavailable={unavailable || undefined}
      aria-busy={loading || undefined}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  heading = 'h2',
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  heading?: 'h1' | 'h2';
}) {
  const Heading = heading;
  return (
    <section className={styles.empty}>
      {icon && (
        <div className={styles.medallion} aria-hidden="true">
          {icon}
        </div>
      )}
      <Heading>{title}</Heading>
      <p>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}

export function Skeleton({
  label = 'Loading',
  lines = 3,
}: {
  label?: string;
  lines?: number;
}) {
  return (
    <div role="status" aria-label={label} className={styles.skeleton}>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

export function Logo({ markOnly = false }: { markOnly?: boolean }) {
  return (
    <span className={styles.logo}>
      <svg
        width="31"
        height="22"
        viewBox="0 0 48 32"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M24 16c-5-7-8-9-12-9a9 9 0 0 0 0 18c4 0 7-2 12-9s8-9 12-9a9 9 0 0 1 0 18c-4 0-7-2-12-9Z"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!markOnly && <span>Infinite</span>}
    </span>
  );
}
