import { useEffect, useRef, useState } from 'react';
import { settingsRepository } from '../db/instance';
import { Button } from '../shared/ui/controls';
import { flushPendingEdits } from './pending-edits';
import styles from './pwa-updates.module.css';

function activateWorker(worker: ServiceWorker): Promise<void> {
  const workers = navigator.serviceWorker;
  if (workers.controller === worker) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      workers.removeEventListener('controllerchange', onControllerChange);
      reject(new Error('The updated service worker did not take control.'));
    }, 10_000);

    function onControllerChange() {
      if (workers.controller !== worker) return;
      clearTimeout(timer);
      workers.removeEventListener('controllerchange', onControllerChange);
      resolve();
    }

    workers.addEventListener('controllerchange', onControllerChange);
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

export function PwaUpdates() {
  const registration = useRef<ServiceWorkerRegistration>(null);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [registrationFailed, setRegistrationFailed] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let canceled = false;
    let unwatch: (() => void) | undefined;

    const scope = import.meta.env.BASE_URL;
    void navigator.serviceWorker
      .register(scope + 'sw.js', { scope })
      .then((registered) => {
        if (canceled) return;
        registration.current = registered;
        let installing: ServiceWorker | null = null;

        function checkWaiting() {
          if (registered.active && registered.waiting) setAvailable(true);
        }

        function watchInstallation() {
          installing?.removeEventListener('statechange', checkWaiting);
          installing = registered.installing;
          installing?.addEventListener('statechange', checkWaiting);
          checkWaiting();
        }

        registered.addEventListener('updatefound', watchInstallation);
        watchInstallation();
        unwatch = () => {
          registered.removeEventListener('updatefound', watchInstallation);
          installing?.removeEventListener('statechange', checkWaiting);
        };
      })
      .catch(() => {
        if (!canceled) setRegistrationFailed(true);
      });

    return () => {
      canceled = true;
      unwatch?.();
    };
  }, []);

  if (registrationFailed) {
    return (
      <aside className={styles.update} aria-label="Offline availability">
        <p role="status">
          Offline setup couldn’t finish. Reload when you’re connected.
        </p>
      </aside>
    );
  }

  if (!available) return null;

  async function applyUpdate() {
    setLoading(true);
    setError('');
    try {
      if (
        !(await settingsRepository.whenIdle()) ||
        !(await flushPendingEdits())
      )
        throw new Error('A workspace change could not be saved.');
      const waiting = registration.current?.waiting;
      if (waiting) await activateWorker(waiting);
      if (
        !(await settingsRepository.whenIdle()) ||
        !(await flushPendingEdits())
      )
        throw new Error('A workspace change could not be saved.');
      window.location.reload();
    } catch {
      setError(
        'The update couldn’t finish. Check that your changes are saved, then try again.',
      );
      setLoading(false);
    }
  }

  return (
    <aside className={styles.update} aria-label="Infinite update">
      <p role="status">An Infinite update is ready.</p>
      <Button loading={loading} onClick={() => void applyUpdate()}>
        Update and reload
      </Button>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </aside>
  );
}
