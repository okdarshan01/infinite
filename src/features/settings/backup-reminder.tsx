import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { describeWorkspace } from '../../backup/records';
import { database } from '../../db/instance';
import type { DeviceSettings, LocalDate } from '../../db/models';
import { addDays, dateKey } from '../../shared/lib/local-date';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button } from '../../shared/ui/controls';
import { Card } from '../../shared/ui/surfaces';
import styles from './backup.module.css';

export function backupReminderDue(
  today: LocalDate,
  createdAt: string,
  device: Pick<
    DeviceSettings,
    'lastBackupAt' | 'backupSnoozeUntil' | 'backupReminderDisabled'
  >,
) {
  if (
    device.backupReminderDisabled ||
    (device.backupSnoozeUntil && today < device.backupSnoozeUntil)
  )
    return false;
  const date = new Date(device.lastBackupAt ?? createdAt);
  return (
    Number.isFinite(+date) &&
    today >=
      addDays(
        dateKey(date.getFullYear(), date.getMonth() + 1, date.getDate()),
        14,
      )
  );
}

export function BackupReminderCard({
  todayHeading,
}: {
  todayHeading?: boolean;
}) {
  const { workspace, device } = useSettings();
  const today = useLocalToday();
  const [error, setError] = useState('');
  const read = useCallback(
    () => describeWorkspace(database, workspace.workspaceId),
    [workspace.workspaceId],
  );
  const data = useLiveData(read)?.data;
  if (
    !data?.hasData ||
    !data.createdAt ||
    !backupReminderDue(today, data.createdAt, device)
  )
    return null;

  function dismiss(disable: boolean) {
    setError('');
    void database.deviceSettings
      .update(
        'device',
        disable
          ? { backupReminderDisabled: true }
          : { backupSnoozeUntil: addDays(today, 7) },
      )
      .catch(() =>
        setError('The reminder preference couldn’t be saved. Try again.'),
      );
  }

  const Heading = todayHeading ? 'h3' : 'h2';
  return (
    <Card className={styles.card} role="region" aria-label="Backup reminder">
      <Heading>Make a backup when you’re ready</Heading>
      <p>
        A recent copy can help you recover your workspace if this browser’s data
        is cleared.
      </p>
      <div className={styles.actions}>
        <Link to="/settings/backup" state={{ backupIntent: 'export' }}>
          Back up my data
        </Link>
        <Button variant="quiet" onClick={() => dismiss(false)}>
          Remind me later
        </Button>
        <Button variant="quiet" onClick={() => dismiss(true)}>
          Don’t remind me
        </Button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </Card>
  );
}
