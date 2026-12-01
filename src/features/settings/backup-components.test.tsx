import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { addDays, localToday } from '../../shared/lib/local-date';
import { verifyArchive } from '../../backup/archive';
import BackupScreen from './backup-screen';
import { backupReminderDue } from './backup-reminder';

vi.mock('../../app/settings-context', () => ({
  useSettings() {
    return {
      workspace: { workspaceId: 'example', onboarded: true },
      device: { theme: 'system', allowedContext: [] },
    };
  },
}));

vi.mock('../../shared/lib/use-live-data', () => ({
  useLiveData() {
    return {
      data: {
        counts: { notes: 3, goals: 1, libraryItems: 0, weeklyReviews: 0 },
        habits: 0,
        hasData: true,
        estimate: 1700,
        revision: 4,
        createdAt: '2026-11-01T12:00:00.000Z',
      },
    };
  },
}));
vi.mock('../../backup/records', async (original) => ({
  ...(await original<typeof import('../../backup/records')>()),
  describeWorkspace: async () => ({ hasData: true, revision: 4 }),
}));
vi.mock('../../backup/archive', () => ({
  verifyArchive: vi.fn(),
  snapshotSize: () => 1700,
}));
vi.mock('./backup-file', () => ({
  canStreamBackup: () => false,
  validateReaderPdf: vi.fn(),
}));

function open() {
  return render(
    <MemoryRouter>
      <BackupScreen />
    </MemoryRouter>,
  );
}

function upload() {
  fireEvent.change(screen.getByLabelText('Choose backup file'), {
    target: {
      files: [
        new File(['test'], 'backup.liminal.zip', { type: 'application/zip' }),
      ],
    },
  });
}

beforeEach(() => vi.clearAllMocks());

it('defaults to PDF files and leaves personal Coach conversations off', async () => {
  const user = userEvent.setup();
  open();
  expect(
    screen.getByRole('checkbox', { name: 'Include PDF files' }),
  ).toBeChecked();
  expect(
    screen.getByRole('checkbox', { name: 'Include Coach conversations' }),
  ).not.toBeChecked();
  await user.click(
    screen.getByRole('checkbox', { name: 'Include Coach conversations' }),
  );
  expect(
    screen.getByRole('checkbox', { name: 'Include Coach conversations' }),
  ).toBeChecked();
  expect(screen.getByText(/Last backup/)).toHaveTextContent(
    'No backup recorded',
  );
});

it('offers a safety copy before typed replacement of a populated workspace', async () => {
  const user = userEvent.setup();
  vi.mocked(verifyArchive).mockResolvedValue({
    manifest: {
      format: 'liminal-backup',
      formatVersion: 1,
      appVersion: '0.1.0',
      schemaVersion: 7,
      createdAt: '2026-11-30T12:30:00.000Z',
      includes: { pdfs: false, coach: false },
      entries: {},
      sections: { notes: 1 },
    },
    rows: {} as never,
    close: vi.fn().mockResolvedValue(undefined),
    readAsset: vi.fn(),
  });
  open();
  upload();
  expect(
    await screen.findByRole('heading', { name: 'Review this backup' }),
  ).toBeVisible();
  const input = screen.getByLabelText('Type RESTORE to replace this workspace');
  expect(input).toBeDisabled();
  expect(
    screen.getByRole('button', {
      name: 'Download a backup of my current data first',
    }),
  ).toBeEnabled();
  await user.click(
    screen.getByRole('checkbox', {
      name: 'I choose to continue without a safety backup',
    }),
  );
  await user.type(input, 'RESTORE');
  expect(
    screen.getByRole('button', { name: 'Replace workspace' }),
  ).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Cancel restore' }));
  expect(
    screen.queryByRole('heading', { name: 'Review this backup' }),
  ).not.toBeInTheDocument();
});

it('announces validation failure and protects the erase confirmation', async () => {
  const { BackupError } = await import('../../backup/records');
  vi.mocked(verifyArchive).mockRejectedValue(
    new BackupError('This file is not a Liminal backup.'),
  );
  const user = userEvent.setup();
  open();
  upload();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This file is not a Liminal backup.',
  );
  await user.click(screen.getByRole('button', { name: /^Erase all data$/ }));
  const dialog = screen.getByRole('dialog');
  expect(
    within(dialog).getByRole('button', { name: 'Erase this workspace' }),
  ).toBeDisabled();
  expect(
    within(dialog).getByLabelText('Type ERASE to remove your data'),
  ).toBeDisabled();
  await user.click(
    within(dialog).getByRole('button', { name: 'Keep my data' }),
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('waits 14 local days and respects snooze, a recent backup, and dismissal', () => {
  vi.useFakeTimers();
  try {
    const first = new Date(2026, 10, 1, 12);
    vi.setSystemTime(first);
    const firstDay = localToday();
    const createdAt = first.toISOString();
    expect(backupReminderDue(addDays(firstDay, 13), createdAt, {})).toBe(false);
    expect(backupReminderDue(addDays(firstDay, 14), createdAt, {})).toBe(true);
    expect(
      backupReminderDue(addDays(firstDay, 14), createdAt, {
        backupSnoozeUntil: addDays(firstDay, 21),
      }),
    ).toBe(false);
    expect(
      backupReminderDue(addDays(firstDay, 21), createdAt, {
        backupReminderDisabled: true,
      }),
    ).toBe(false);
    vi.setSystemTime(new Date(2026, 10, 15, 12));
    expect(
      backupReminderDue(localToday(), createdAt, {
        lastBackupAt: new Date().toISOString(),
      }),
    ).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
