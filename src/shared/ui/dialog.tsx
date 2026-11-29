import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { IconButton } from './controls';
import { Icon } from './icons';
import styles from './overlay.module.css';

interface DialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  initialFocus?: RefObject<HTMLElement | null>;
  dismissible?: boolean;
  className?: string;
}

function focusableChildren(dialog: HTMLDialogElement): HTMLElement[] {
  return Array.from(
    dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]',
    ),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.closest('[hidden]') &&
      !element.matches(':disabled') &&
      element.getClientRects().length > 0,
  );
}

function OpenDialog({
  title,
  children,
  onClose,
  initialFocus,
  dismissible = true,
  className,
}: Omit<DialogProps, 'open'>) {
  const titleId = useId();
  const element = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = element.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    (initialFocus?.current ?? focusableChildren(dialog)[0] ?? dialog).focus();

    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [initialFocus]);

  return (
    <dialog
      ref={element}
      className={[styles.dialog, className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const focusable = focusableChildren(event.currentTarget);
        const target = event.shiftKey ? focusable.at(-1) : focusable[0];
        const boundary = event.shiftKey ? focusable[0] : focusable.at(-1);
        if (focusable.length === 0 || document.activeElement === boundary) {
          event.preventDefault();
          target?.focus();
        }
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id={titleId}>{title}</h2>
        {dismissible && (
          <IconButton label="Close dialog" onClick={onClose}>
            <Icon name="close" />
          </IconButton>
        )}
      </div>
      {children}
    </dialog>
  );
}

export function Dialog({ open, ...props }: DialogProps) {
  return open ? <OpenDialog {...props} /> : null;
}
