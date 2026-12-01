import { localToday } from '../shared/lib/local-date';
import { reviewPath, reviewWeek } from '../features/review/review-domain';
import { reviewRepository } from '../features/review/review-repository';
import { liveQuery } from 'dexie';
import { useEffect, useId, useRef, useState } from 'react';
import type { IconName } from '../shared/ui/icons';
import { pdfPagePath } from '../features/library/library-domain';
import { libraryRepository } from '../features/library/library-repository';
import { queueLibraryFiles } from '../features/library/library-upload-request';
import { notesRepository } from '../features/notes/notes-repository';
import { planningRepository } from '../db/planning-repository';
import {
  planningMatches,
  readPlanningTitles,
} from '../features/planning/planning-titles';
import type { PlanningTitle } from '../features/planning/planning-titles';
import type { LibraryItem, Note } from '../db/models';
import { flushPendingEdits } from './pending-edits';
import { useSettings } from './settings-context';
import { useLocation, useNavigate } from 'react-router';
import { Dialog } from '../shared/ui/dialog';
import { Icon } from '../shared/ui/icons';
import { navigationCommands } from './sections';
import styles from './shell.module.css';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { workspace } = useSettings();
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [notes, setNotes] = useState<Note[]>([]);
  const [pdfs, setPdfs] = useState<LibraryItem[]>([]);
  const [planning, setPlanning] = useState<PlanningTitle[]>([]);
  const [error, setError] = useState('');
  const busy = useRef(false);

  useEffect(() => {
    const subscription = liveQuery(() =>
      notesRepository.list(workspace.workspaceId),
    ).subscribe({
      next: setNotes,
      error: () =>
        setError(
          'Notes couldn’t be searched. You can still navigate between sections.',
        ),
    });
    return () => subscription.unsubscribe();
  }, [workspace.workspaceId]);

  useEffect(() => {
    const subscription = liveQuery(() =>
      libraryRepository.list(workspace.workspaceId),
    ).subscribe({
      next: setPdfs,
      error: () => setError('Library titles couldn’t be searched.'),
    });
    return () => subscription.unsubscribe();
  }, [workspace.workspaceId]);

  useEffect(() => {
    const subscription = liveQuery(() =>
      readPlanningTitles(planningRepository, workspace.workspaceId),
    ).subscribe({
      next: setPlanning,
      error: () =>
        setError('Goal, habit, and sheet titles couldn’t be searched.'),
    });
    return () => subscription.unsubscribe();
  }, [workspace.workspaceId]);

  const term = query.trim().toLocaleLowerCase();
  const base = [
    ...navigationCommands.map((item) => ({
      ...item,
      label:
        item.path === '/sheets/all'
          ? 'Open Sheets'
          : item.path === '/search'
            ? 'Search workspace'
            : item.path === '/library'
              ? 'Open Library'
              : item.path === '/calendar'
                ? 'Open Calendar'
                : item.path === '/habits'
                  ? 'Open Habits'
                  : item.path === '/coach'
                    ? 'Open Coach'
                    : item.label,
    })),
    {
      path: '/habits?view=table',
      label: 'Open check-in table',
      icon: 'sheets' as IconName,
    },
    {
      path: '/sheets/all?new=sheet',
      label: 'New sheet',
      icon: 'sheets' as IconName,
    },
    { path: 'add-pdf', label: 'Add PDF', icon: 'library' as IconName },
    { path: '/goals?new=goal', label: 'New goal', icon: 'goals' as IconName },
    {
      path: '/habits?new=habit',
      label: 'New habit',
      icon: 'sheets' as IconName,
    },
    {
      path: '/calendar?new=event',
      label: 'New event',
      icon: 'calendar' as IconName,
    },
    {
      path: 'go-today',
      label: 'Go to Today',
      icon: 'calendar' as IconName,
    },
    {
      path: '/coach?action=new',
      label: 'New conversation',
      icon: 'coach' as IconName,
    },
    {
      path: '/settings/coach?panel=context',
      label: 'What the Coach can see',
      icon: 'coach' as IconName,
    },
    {
      path: 'start-review',
      label: 'Start weekly review',
      icon: 'review' as IconName,
    },
    {
      path: '/review?panel=history',
      label: 'Open review history',
      icon: 'review' as IconName,
    },
    {
      path: reviewPath(reviewWeek(localToday())),
      label: "Go to this week's review",
      icon: 'review' as IconName,
    },
    {
      path: 'backup-export',
      label: 'Back up my data',
      icon: 'backup' as IconName,
    },
    {
      path: 'backup-restore',
      label: 'Restore from backup',
      icon: 'backup' as IconName,
    },
    { path: 'new-note', label: 'New note', icon: 'notes' as IconName },
  ];
  const matches = term
    ? notes
        .filter((note) =>
          (note.title.trim() || 'Untitled note')
            .toLocaleLowerCase()
            .includes(term),
        )
        .slice(0, 8)
        .map(({ noteId, title }) => ({
          path: '/notes/' + noteId,
          label: title.trim() || 'Untitled note',
          icon: 'notes' as IconName,
        }))
    : [];
  const navigation = base.filter(({ label }) =>
    label.toLocaleLowerCase().includes(term),
  );
  const commands = [
    ...navigation,
    ...matches,
    ...planningMatches(planning, term)
      .filter((item) => !navigation.some(({ path }) => path === item.path))
      .slice(0, 8),
    ...pdfs
      .filter((item) => term && item.title.toLocaleLowerCase().includes(term))
      .slice(0, 8)
      .map((item) => ({
        path: pdfPagePath(item.itemId),
        label: item.title,
        icon: 'library' as IconName,
      })),
  ];
  const selected = Math.min(active, Math.max(0, commands.length - 1));

  function optionId(index: number) {
    return listId + '-' + index;
  }

  async function choose(path: string) {
    if (busy.current) return;
    if (path === 'add-pdf') {
      fileInput.current?.click();
      return;
    }
    busy.current = true;
    try {
      const saved = await flushPendingEdits();
      if (
        !saved &&
        pathname.startsWith('/sheets/') &&
        pathname !== '/sheets/all'
      ) {
        setError('Return to the spreadsheet to review unsaved changes.');
        return;
      }
      if (path === 'new-note') {
        const note = await notesRepository.create(workspace.workspaceId);
        onClose();
        void navigate('/notes/' + note.noteId, { state: { focusTitle: true } });
      } else if (path === 'start-review') {
        const review = await reviewRepository.start(
          workspace.workspaceId,
          localToday(),
        );
        onClose();
        void navigate(reviewPath(review.weekStart));
      } else if (path === 'backup-export' || path === 'backup-restore') {
        onClose();
        void navigate('/settings/backup', {
          state: {
            backupIntent: path === 'backup-export' ? 'export' : 'restore',
          },
        });
      } else {
        onClose();
        void navigate(path === 'go-today' ? '/calendar' : path);
      }
    } catch {
      setError('This command couldn’t finish. Try again.');
    } finally {
      busy.current = false;
    }
  }

  function changeActive(index: number) {
    setActive(index);
    document
      .getElementById(optionId(index))
      ?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <Dialog title="Command palette" open onClose={onClose} initialFocus={input}>
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept=".pdf,application/pdf"
        aria-label="Choose PDFs from command palette"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          if (!files.length) return;
          queueLibraryFiles(files);
          void choose('/library');
        }}
      />
      <label className={styles.visuallyHidden} htmlFor={listId + '-filter'}>
        Find a section, note or PDF
      </label>
      <input
        ref={input}
        id={listId + '-filter'}
        className={styles.paletteInput}
        value={query}
        placeholder="Find a section, note or PDF"
        role="combobox"
        aria-expanded={commands.length > 0}
        aria-autocomplete="list"
        aria-controls={commands.length ? listId : undefined}
        aria-activedescendant={commands.length ? optionId(selected) : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (!commands.length) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const offset = event.key === 'ArrowDown' ? 1 : -1;
            changeActive(
              (selected + offset + commands.length) % commands.length,
            );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            void choose(commands[selected].path);
          }
        }}
      />
      {error && (
        <p className={styles.paletteEmpty} role="alert">
          {error}
        </p>
      )}
      {commands.length > 0 ? (
        <ul
          className={styles.commands}
          id={listId}
          role="listbox"
          aria-label="Workspace sections"
        >
          {commands.map(({ path, label, icon }, index) => (
            <li
              key={path}
              id={optionId(index)}
              role="option"
              aria-selected={selected === index}
              onPointerMove={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void choose(path)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.paletteEmpty} role="status">
          No sections match. Try a different section or title.
        </p>
      )}
    </Dialog>
  );
}
