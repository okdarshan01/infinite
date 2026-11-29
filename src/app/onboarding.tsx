import { useLayoutEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { settingsRepository } from '../db/instance';
import { Button, Input } from '../shared/ui/controls';
import { Icon } from '../shared/ui/icons';
import { Logo } from '../shared/ui/surfaces';
import { useSettings } from './settings-context';
import { isWorkspaceRoute } from './sections';
import styles from './onboarding.module.css';

export function Onboarding() {
  const { workspace } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const requested = location.state?.returnTo;
  const returnTo =
    typeof requested === 'string' && isWorkspaceRoute(requested.split('?')[0])
      ? requested
      : null;
  const destination = returnTo ?? '/notes';
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    document.title = 'Welcome · Infinite';
  }, []);

  async function finish(displayName: string, createNote = false) {
    setSaving(true);
    setError('');
    try {
      await settingsRepository.completeOnboarding(
        workspace.workspaceId,
        displayName,
      );
      void navigator.storage?.persist().catch(() => false);
      if (createNote && !returnTo) {
        const { notesRepository } =
          await import('../features/notes/notes-repository');
        const note = await notesRepository.create(workspace.workspaceId);
        void navigate('/notes/' + note.noteId, {
          replace: true,
          state: { focusTitle: true },
        });
        return;
      }
      void navigate(destination, { replace: true });
    } catch {
      setError(
        'Infinite couldn’t save your settings. Check browser storage and try again.',
      );
      setSaving(false);
    }
  }

  if (workspace.onboarded && !saving && !error)
    return <Navigate replace to={destination} />;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Logo />
      </header>
      <main className={styles.content}>
        <div className={styles.welcome}>
          <h1>Welcome to Infinite.</h1>
          <p className={styles.intro}>
            A personal space for what you read, write, and learn.
          </p>
          <div className={styles.privacy}>
            <Icon name="lock" />
            <p>
              Your data stays in this browser. You can get started without an
              account.
            </p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void finish(name, true);
            }}
            className={styles.form}
          >
            <Input
              name="display-name"
              autoComplete="off"
              maxLength={60}
              label="Display name"
              hint="Optional. Infinite saves this name on this device."
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <div className={styles.actions}>
              <Button type="submit" loading={saving}>
                {returnTo ? 'Continue' : 'Start writing'}
              </Button>
              <Button
                variant="quiet"
                disabled={saving}
                onClick={() => void finish('')}
              >
                Skip
              </Button>
            </div>
          </form>
          <Link
            to="/settings/backup"
            state={{ fromOnboarding: true, returnTo }}
          >
            Restore a backup
          </Link>
        </div>
        <div className={styles.art} aria-hidden="true">
          <Logo markOnly />
        </div>
      </main>
    </div>
  );
}
