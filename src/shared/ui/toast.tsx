import { createContext, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, IconButton } from './controls';
import { Icon } from './icons';
import styles from './toast.module.css';

interface ToastMessage {
  message: string;
  kind?: 'info' | 'success' | 'error';
  action?: { label: string; run: () => void };
}

const ToastContext = createContext<((toast: ToastMessage) => void) | null>(
  null,
);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<(ToastMessage & { id: number })[]>(
    [],
  );
  const nextId = useRef(0);
  const latest = messages.at(-1);
  const dismiss = (id: number) =>
    setMessages((current) => current.filter((toast) => toast.id !== id));

  return (
    <ToastContext.Provider
      value={(toast) => {
        const id = ++nextId.current;
        setMessages((current) => [...current, { ...toast, id }].slice(-3));
      }}
    >
      {children}
      <div className={styles.announcement} role="status" aria-atomic="true">
        {latest && <span key={latest.id}>{latest.message}</span>}
      </div>
      {messages.length > 0 && (
        <aside className={styles.stack} aria-label="Notifications">
          {messages.map((toast) => (
            <div
              className={styles.toast}
              key={toast.id}
              data-kind={toast.kind ?? 'info'}
            >
              <Icon name={toast.kind === 'success' ? 'check' : 'info'} />
              <p>{toast.message}</p>
              {toast.action && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    toast.action?.run();
                    dismiss(toast.id);
                  }}
                >
                  {toast.action.label}
                </Button>
              )}
              <IconButton
                label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
              >
                <Icon name="close" />
              </IconButton>
            </div>
          ))}
        </aside>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('ToastProvider is missing.');
  return show;
}
