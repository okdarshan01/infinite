import { ReviewReminderSettings } from '../review/review-reminder';
import { productTagline } from '../../shared/brand';
import { PlanningSettings } from './planning-settings';
import { useCallback, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { settingsRepository } from '../../db/instance';
import type { Theme } from '../../db/models';
import { useSettings } from '../../app/settings-context';
import { themeOptions } from '../../app/theme';
import { Icon } from '../../shared/ui/icons';
import { Card, EmptyState } from '../../shared/ui/surfaces';
import { formatBytes } from '../library/library-domain';
import { libraryRepository } from '../library/library-repository';
import { useLiveData } from '../../shared/lib/use-live-data';
import styles from './settings-screen.module.css';

export function SettingsScreen() {
  const {
    device,
    workspace: { workspaceId },
  } = useSettings();
  const readUsage = useCallback(
    () => libraryRepository.totalBytes(workspaceId),
    [workspaceId],
  );
  const usage = useLiveData(readUsage);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Theme | null>(null);
  const checkedTheme = pending ?? device.theme;

  function changeTheme(theme: Theme) {
    setError('');
    setPending(theme);
    void settingsRepository
      .setTheme(theme)
      .catch(() => {
        setError('Liminal couldn’t save your theme. Try again.');
      })
      .finally(() => {
        setPending((current) => (current === theme ? null : current));
      });
  }

  return (
    <div className={styles.stack}>
      <Card>
        <fieldset className={styles.fieldset}>
          <legend>Appearance</legend>
          <p id="theme-help">Choose how Liminal looks on this device.</p>
          <div className={styles.options}>
            {themeOptions.map(({ value, label }) => (
              <label key={value} className={styles.choice}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={checkedTheme === value}
                  aria-describedby={
                    error ? 'theme-help theme-error' : 'theme-help'
                  }
                  onChange={() => changeTheme(value)}
                />
                <Icon
                  name={
                    value === 'light'
                      ? 'sun'
                      : value === 'dark'
                        ? 'moon'
                        : 'system'
                  }
                />
                {label}
              </label>
            ))}
          </div>
          {error && (
            <p id="theme-error" className={styles.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </Card>
      <Card>
        <div className={styles.card}>
          <Icon name="lock" />
          <div>
            <h2>Workspace data</h2>
            <p>
              Your workspace is saved in this browser. Clearing site data
              removes the local copy.
            </p>
            <p>
              Library storage ·{' '}
              {usage?.failed
                ? 'Unavailable'
                : usage?.data === undefined
                  ? 'Calculating…'
                  : formatBytes(usage.data)}
            </p>
            <Link to="/settings/backup">About backup and restore</Link>
          </div>
        </div>
      </Card>
      <Card>
        <div className={styles.card}>
          <Icon name="coach" />
          <div>
            <h2>Growth Coach</h2>
            <p>Review sharing preferences and clear local chat history.</p>
            <Link to="/settings/coach">Open Coach settings</Link>
          </div>
        </div>
      </Card>
      <PlanningSettings />
      <ReviewReminderSettings />
      <Card>
        <div className={styles.card}>
          <Icon name="info" />
          <div>
            <h2>About Liminal</h2>
            <p>{productTagline}</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function BackupScreen() {
  const { workspace } = useSettings();
  const location = useLocation();
  const fromOnboarding =
    location.state?.fromOnboarding === true || !workspace.onboarded;

  return (
    <Card>
      <EmptyState
        title="Backup and restore are coming"
        description="In a later milestone, you’ll be able to save a copy of your workspace and restore it in this browser."
        icon={<Icon name="backup" />}
        action={
          <Link
            to={fromOnboarding ? '/onboarding' : '/settings'}
            state={
              fromOnboarding
                ? { returnTo: location.state?.returnTo }
                : undefined
            }
          >
            {fromOnboarding ? 'Back to welcome' : 'Back to Settings'}
          </Link>
        }
      />
    </Card>
  );
}
