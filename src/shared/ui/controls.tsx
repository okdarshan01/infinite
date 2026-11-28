import { useId } from 'react';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import styles from './controls.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  type = 'button',
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={[styles.button, styles[variant], className]
        .filter(Boolean)
        .join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {children}
    </button>
  );
}

type IconButtonProps = Omit<ButtonProps, 'aria-label'> & { label: string };

export function IconButton({
  label,
  className,
  variant = 'quiet',
  ...props
}: IconButtonProps) {
  return (
    <Button
      {...props}
      variant={variant}
      aria-label={label}
      className={[styles.iconButton, className].filter(Boolean).join(' ')}
    />
  );
}

interface FieldDescription {
  label: string;
  hint?: string;
  error?: string;
}

type InputProps = ComponentPropsWithRef<'input'> & FieldDescription;
type TextareaProps = ComponentPropsWithRef<'textarea'> & FieldDescription;

function Field({
  id,
  label,
  hint,
  error,
  children,
}: FieldDescription & {
  id: string;
  children: (description: string | undefined) => ReactNode;
}) {
  const description = [hint && id + '-hint', error && id + '-error']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children(description || undefined)}
      {hint && (
        <p className={styles.hint} id={id + '-hint'}>
          {hint}
        </p>
      )}
      {error && (
        <p className={styles.error} id={id + '-error'}>
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({
  id,
  label,
  hint,
  error,
  className,
  ...props
}: InputProps) {
  const fallback = useId();
  const fieldId = id ?? fallback;
  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      {(description) => (
        <input
          {...props}
          id={fieldId}
          className={[styles.control, className].filter(Boolean).join(' ')}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={
            [props['aria-describedby'], description]
              .filter(Boolean)
              .join(' ') || undefined
          }
        />
      )}
    </Field>
  );
}

export function Textarea({
  id,
  label,
  hint,
  error,
  className,
  ...props
}: TextareaProps) {
  const fallback = useId();
  const fieldId = id ?? fallback;
  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      {(description) => (
        <textarea
          rows={4}
          {...props}
          id={fieldId}
          className={[styles.control, styles.textarea, className]
            .filter(Boolean)
            .join(' ')}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={
            [props['aria-describedby'], description]
              .filter(Boolean)
              .join(' ') || undefined
          }
        />
      )}
    </Field>
  );
}
