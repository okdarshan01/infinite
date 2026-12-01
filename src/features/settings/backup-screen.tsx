import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { flushPendingEdits } from '../../app/pending-edits';
import { snapshotSize, verifyArchive } from '../../backup/archive';
import type { Manifest, VerifiedBackup } from '../../backup/archive';
import { limits } from '../../backup/limits';
import {
  clearDeviceCopies,
  createBackup,
  eraseWorkspace,
  handleErasureResult,
  replaceWorkspace,
} from '../../backup/operations';
import {
  BackupError,
  describeWorkspace,
  readSnapshot,
} from '../../backup/records';
import type { BackupOptions, WorkspaceVersion } from '../../backup/records';
import { database, settingsRepository } from '../../db/instance';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button, Input } from '../../shared/ui/controls';
import { Card } from '../../shared/ui/surfaces';
import { Dialog } from '../../shared/ui/dialog';
import { formatBytes } from '../library/library-domain';
import {
  canStreamBackup,
  getBackupDestination,
  validateReaderPdf,
} from './backup-file';
import styles from './backup.module.css';

type Job = 'export' | 'validate' | 'restore' | 'erase';
type Preview = {
  verified: VerifiedBackup;
  observed: WorkspaceVersion;
  hadData: boolean;
};
type Activity = { message: string; completed: number; total: number };
let latestRestore:
  { previousWorkspaceId: string; manifest: Manifest } | undefined;

const labels = [
  ['notes', 'Notes'],
  ['folders', 'Folders'],
  ['tags', 'Tags'],
  ['library', 'PDFs'],
  ['highlights', 'Highlights'],
  ['goals', 'Goals'],
  ['milestones', 'Milestones'],
  ['spreadsheets', 'Spreadsheets'],
  ['spreadsheet-rows', 'Spreadsheet rows'],
  ['habits', 'Habits'],
  ['habit-logs', 'Check-ins'],
  ['calendar', 'Calendar items'],
  ['weekly-reviews', 'Weekly reviews'],
  ['coach', 'Coach messages'],
] as const;

function instant(stamp: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(stamp),
  );
}

function explanation(reason: unknown) {
  if (reason instanceof BackupError) return reason.message;
  if (reason instanceof Error && reason.name === 'QuotaExceededError')
    return 'This browser ran out of space. Your workspace is still available. Free some storage and try again.';
  return 'Liminal couldn’t finish this step. Try again or choose another backup.';
}

function Counts({ manifest }: { manifest: Manifest }) {
  return (
    <dl className={styles.counts}>
      {labels
        .filter(([key]) => manifest.sections[key] !== undefined)
        .map(([key, title]) => (
          <div key={key}>
            <dt>{title}</dt>
            <dd>{manifest.sections[key]}</dd>
          </div>
        ))}
    </dl>
  );
}

export default function BackupScreen() {
  const { device, workspace } = useSettings();
  const location = useLocation();
  const fromOnboarding = !workspace.onboarded;
  const returnTo = location.state?.returnTo as string | undefined;
  const [options, setOptions] = useState<BackupOptions>({
    pdfs: true,
    coach: false,
  });
  const [job, setJob] = useState<Job>();
  const [activity, setActivity] = useState<Activity>();
  const [preview, setPreview] = useState<Preview>();
  const [erase, setErase] = useState<WorkspaceVersion>();
  const [confirm, setConfirm] = useState('');
  const [skip, setSkip] = useState(false);
  const [safetySaved, setSafetySaved] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showSuccess, setShowSuccess] = useState(true);
  const running = useRef<AbortController>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const exportHeading = useRef<HTMLHeadingElement>(null);
  const workspaceId = workspace.workspaceId;
  const result =
    latestRestore && latestRestore.previousWorkspaceId !== workspaceId
      ? latestRestore.manifest
      : undefined;
  const read = useCallback(async () => {
    const description = await describeWorkspace(database, workspaceId);
    try {
      return {
        ...description,
        estimate: snapshotSize(await readSnapshot(database, options), options),
        estimateError: undefined,
      };
    } catch (reason) {
      return {
        ...description,
        estimate: undefined,
        estimateError: explanation(reason),
      };
    }
  }, [workspaceId, options]);
  const data = useLiveData(read);
  const current = data?.data;
  const largeDownload =
    current?.estimate !== undefined &&
    current.estimate > limits.download - limits.manifest;
  const confirmed = safetySaved || skip || (!erase && !preview?.hadData);

  useEffect(() => () => running.current?.abort(), []);
  useEffect(
    () => () => {
      void preview?.verified.close();
    },
    [preview],
  );
  useEffect(() => {
    if (location.state?.backupIntent === 'restore') fileInput.current?.focus();
    else if (location.state?.backupIntent === 'export')
      exportHeading.current?.focus();
  }, [location.key, location.state]);

  async function run(kind: Job, work: (signal: AbortSignal) => Promise<void>) {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setJob(kind);
    setActivity(undefined);
    setError('');
    setMessage('');
    try {
      await work(controller.signal);
    } catch (reason) {
      if (
        controller.signal.aborted ||
        (reason instanceof Error && reason.name === 'AbortError')
      ) {
        setMessage(
          kind === 'export'
            ? 'Backup cancelled.'
            : kind === 'validate'
              ? 'Backup check cancelled.'
              : 'Replacement cancelled. Your workspace is still here.',
        );
      } else setError(explanation(reason));
    } finally {
      running.current = null;
      setJob(undefined);
      setActivity(undefined);
    }
  }

  function progress(message: string, completed: number, total: number) {
    setActivity({ message, completed, total });
  }

  function startExport(safety = false) {
    return run('export', async (signal) => {
      // The file picker needs the click's user activation.
      const destination = await getBackupDestination();
      try {
        if (
          !(await flushPendingEdits()) ||
          !(await settingsRepository.whenIdle())
        )
          throw new BackupError(
            'Some edits couldn’t be saved. Resolve them before creating a backup.',
          );
        const dated = await createBackup(
          database,
          options,
          signal,
          progress,
          destination.finish,
          destination.output,
        );
        if (safety) setSafetySaved(true);
        setMessage(
          dated
            ? 'Backup file ready.'
            : 'Backup file ready. This browser couldn’t record the backup date.',
        );
      } catch (error) {
        await destination.cancel();
        throw error;
      }
    });
  }

  function clearConfirmation() {
    setConfirm('');
    setSkip(false);
    setSafetySaved(false);
  }

  function startValidation(file?: File) {
    if (!file || running.current) return;
    setPreview(undefined);
    setErase(undefined);
    clearConfirmation();
    void run('validate', async (signal) => {
      const verified = await verifyArchive(
        file,
        signal,
        progress,
        validateReaderPdf,
      );
      try {
        const description = await describeWorkspace(database, workspaceId);
        signal.throwIfAborted();
        if (description.revision === undefined)
          throw new BackupError(
            'Your workspace changed. Reopen Backup and try again.',
          );
        setPreview({
          verified,
          observed: { workspaceId, revision: description.revision },
          hadData: description.hasData,
        });
      } catch (reason) {
        await verified.close();
        throw reason;
      }
    });
  }

  function startRestore() {
    if (!preview || confirm !== 'RESTORE' || !confirmed) return;
    void run('restore', async (signal) => {
      if (!(await flushPendingEdits()))
        throw new BackupError(
          'Some edits couldn’t be saved. Resolve them before replacing this workspace.',
        );
      progress(
        'Preparing replacement',
        0,
        preview.verified.rows.libraryItems.length,
      );
      latestRestore = {
        previousWorkspaceId: workspaceId,
        manifest: preview.verified.manifest,
      };
      try {
        await replaceWorkspace(
          database,
          preview.verified,
          preview.observed,
          signal,
          progress,
        );
      } catch (reason) {
        latestRestore = undefined;
        throw reason;
      }
    });
  }

  function startErase() {
    if (!erase || confirm !== 'ERASE' || !confirmed) return;
    void run('erase', async (signal) => {
      if (!(await flushPendingEdits()))
        throw new BackupError(
          'Some edits couldn’t be saved. Close any unsaved work or try again.',
        );
      await eraseWorkspace(database, erase, signal, clearDeviceCopies, () =>
        progress(
          'Waiting for another Liminal tab to close its data connection',
          0,
          0,
        ),
      );
      latestRestore = undefined;
      handleErasureResult();
    });
  }

  const busy = job !== undefined;
  const warning =
    'This file contains personal data. Store it in a secure place.';
  return (
    <div className={styles.page}>
      <Link
        to={fromOnboarding ? '/onboarding' : '/settings'}
        state={fromOnboarding ? { returnTo } : undefined}
      >
        {fromOnboarding ? 'Back to welcome' : 'Back to Settings'}
      </Link>
      {result && showSuccess && (
        <Card className={styles.card}>
          <h2>Workspace restored</h2>
          <p role="status">
            Your backup from {instant(result.createdAt)} is ready to use.
          </p>
          <Counts manifest={result} />
          <Link
            to="/notes"
            onClick={() => {
              latestRestore = undefined;
              setShowSuccess(false);
            }}
          >
            Open workspace
          </Link>
        </Card>
      )}
      <Card className={styles.card}>
        <h2 ref={exportHeading} tabIndex={-1}>
          Back up your workspace
        </h2>
        <p>{warning} You can back up and restore even while offline.</p>
        <p>
          Last backup ·{' '}
          {device.lastBackupAt
            ? instant(device.lastBackupAt)
            : 'No backup recorded on this device'}
        </p>
        <label className={styles.choice}>
          <input
            type="checkbox"
            checked={options.pdfs}
            disabled={busy}
            onChange={(event) =>
              setOptions({ ...options, pdfs: event.target.checked })
            }
          />
          Include PDF files
        </label>
        <p>
          Without PDFs, Library files, covers and highlights are omitted. Notes
          keep their quoted text.
        </p>
        <label className={styles.choice}>
          <input
            type="checkbox"
            checked={options.coach}
            disabled={busy}
            onChange={(event) =>
              setOptions({ ...options, coach: event.target.checked })
            }
          />
          Include Coach conversations
        </label>
        <p>
          Conversations may be personal. Connection details and credentials stay
          on this device.
        </p>
        {current ? (
          <>
            <dl className={styles.counts}>
              {[
                ['Notes', current.counts.notes],
                ['PDFs', options.pdfs ? current.counts.libraryItems : 0],
                ['Highlights', options.pdfs ? current.counts.highlights : 0],
                ['Goals', current.counts.goals],
                ['Habits', current.habits],
                ['Spreadsheets', current.counts.spreadsheets],
                ['Calendar items', current.counts.calendarItems],
                ['Weekly reviews', current.counts.weeklyReviews],
                [
                  'Coach messages',
                  options.coach ? current.counts.coachMessages : 0,
                ],
              ].map(([title, count]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{count}</dd>
                </div>
              ))}
            </dl>
            {current.estimate === undefined ? (
              <p className={styles.warning}>{current.estimateError}</p>
            ) : (
              <p>Estimated size · {formatBytes(current.estimate)}</p>
            )}
            {!current.hasData && (
              <p>
                Your workspace is empty. You can save a copy of its settings.
              </p>
            )}
          </>
        ) : data?.failed ? (
          <p>
            Size is unavailable. If the workspace is too large, try without
            PDFs.
          </p>
        ) : (
          <p role="status">Estimating backup contents…</p>
        )}
        {largeDownload && !canStreamBackup() && (
          <p className={styles.warning}>
            This backup exceeds the 128 MiB browser download limit. Turn off
            Include PDF files or use a browser with direct file saving.
          </p>
        )}
        <div>
          <Button disabled={busy} onClick={() => void startExport()}>
            Download backup
          </Button>
        </div>
      </Card>
      <Card
        className={styles.card}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          startValidation(event.dataTransfer.files[0]);
        }}
      >
        <h2>Restore from backup</h2>
        <p>
          Choose or drop a Liminal backup. We’ll check it before you decide
          whether to replace this workspace.
        </p>
        <label className={styles.choice}>
          <span>Choose backup file</span>
          <input
            ref={fileInput}
            type="file"
            disabled={busy}
            accept=".zip,.liminal,application/zip"
            onChange={(event) => {
              startValidation(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {preview && (
          <>
            <h3>Review this backup</h3>
            <p>Created on {instant(preview.verified.manifest.createdAt)}.</p>
            <Counts manifest={preview.verified.manifest} />
            {current && (
              <p>
                In this workspace · {current.counts.notes} notes,{' '}
                {current.counts.libraryItems} PDFs, {current.counts.goals}{' '}
                goals, {current.habits} habits.
              </p>
            )}
            <p>
              Restore replaces the workspace in this browser. Download a safety
              copy first to keep your current work.
            </p>
            {preview.hadData && (
              <>
                <div>
                  <Button
                    disabled={busy}
                    onClick={() => void startExport(true)}
                  >
                    Download a backup of my current data first
                  </Button>
                </div>
                {!safetySaved && (
                  <label className={styles.choice}>
                    <input
                      type="checkbox"
                      checked={skip}
                      disabled={busy}
                      onChange={(event) => setSkip(event.target.checked)}
                    />
                    I choose to continue without a safety backup
                  </label>
                )}
              </>
            )}
            <Input
              label="Type RESTORE to replace this workspace"
              value={confirm}
              disabled={!confirmed || busy}
              onChange={(event) => setConfirm(event.target.value)}
            />
            <div className={styles.actions}>
              <Button
                variant="danger"
                disabled={busy || !confirmed || confirm !== 'RESTORE'}
                onClick={startRestore}
              >
                Replace workspace
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setPreview(undefined);
                  clearConfirmation();
                }}
              >
                Cancel restore
              </Button>
            </div>
          </>
        )}
      </Card>
      {workspace.onboarded && (
        <Card className={styles.card}>
          <h2>Erase all data on this device</h2>
          <p>
            Remove this workspace and its local settings from this browser. A
            backup file can help you recover your work later.
          </p>
          <div>
            <Button
              variant="danger"
              disabled={busy || current?.revision === undefined}
              onClick={() => {
                if (current?.revision === undefined) return;
                setPreview(undefined);
                clearConfirmation();
                setErase({ workspaceId, revision: current.revision });
              }}
            >
              Erase all data
            </Button>
          </div>
        </Card>
      )}
      <Dialog
        title="Erase all data on this device?"
        open={!!erase}
        onClose={() => {
          if (!busy) {
            setErase(undefined);
            clearConfirmation();
          }
        }}
      >
        <div className={styles.card}>
          <p>
            Erasing removes your notes, PDFs, goals and other workspace data
            from this browser.
          </p>
          <Button disabled={busy} onClick={() => void startExport(true)}>
            Download a backup of my current data first
          </Button>
          {!safetySaved && (
            <label className={styles.choice}>
              <input
                type="checkbox"
                disabled={busy}
                checked={skip}
                onChange={(event) => setSkip(event.target.checked)}
              />
              I choose to erase without a safety backup
            </label>
          )}
          <Input
            label="Type ERASE to remove your data"
            value={confirm}
            disabled={!confirmed || busy}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <div className={styles.actions}>
            <Button
              variant="danger"
              disabled={busy || !confirmed || confirm !== 'ERASE'}
              onClick={startErase}
            >
              Erase this workspace
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setErase(undefined);
                clearConfirmation();
              }}
            >
              Keep my data
            </Button>
          </div>
          {busy && erase && (
            <JobStatus
              job={job}
              activity={activity}
              cancel={() => running.current?.abort()}
            />
          )}
          {message && <p role="status">{message}</p>}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </Dialog>
      {!erase && busy && (
        <Card className={styles.status}>
          <JobStatus
            job={job}
            activity={activity}
            cancel={() => running.current?.abort()}
          />
        </Card>
      )}
      {!erase && message && <p role="status">{message}</p>}
      {!erase && error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const initial: Record<Job, string> = {
  export: 'Preparing your backup',
  validate: 'Checking backup files',
  restore: 'Preparing replacement',
  erase: 'Erasing your workspace',
};

function JobStatus({
  job,
  activity,
  cancel,
}: {
  job: Job;
  activity?: Activity;
  cancel: () => void;
}) {
  const label = activity?.message ?? initial[job];
  return (
    <div className={styles.card}>
      <p role="status">{label}…</p>
      <progress
        aria-label={label}
        max={activity?.total || 1}
        value={activity?.total ? activity.completed : undefined}
      />
      {job !== 'erase' && (
        <div>
          <Button variant="secondary" onClick={cancel}>
            {job === 'export'
              ? 'Cancel backup'
              : job === 'validate'
                ? 'Cancel check'
                : 'Cancel replacement'}
          </Button>
        </div>
      )}
    </div>
  );
}
