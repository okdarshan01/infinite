import { liveQuery } from 'dexie';
import { useEffect, useId, useRef, useState } from 'react';
import type { IconName } from '../shared/ui/icons';
import type { Note } from '../db/models';
import { flushPendingEdits } from './pending-edits';
import { useSettings } from './settings-context';
import { useNavigate } from 'react-router';
import { Dialog } from '../shared/ui/dialog';
import { Icon } from '../shared/ui/icons';
import { navigationCommands } from './sections';
import styles from './shell.module.css';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { workspace } = useSettings();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState('');
  const busy = useRef(false);

  useEffect(() => {
    let closed = false;
    let unsubscribe: (() => void) | undefined;
    void import('../features/notes/notes-repository')
      .then(({ notesRepository }) => {
        if (closed) return;
        const subscription = liveQuery(() =>
          notesRepository.list(workspace.workspaceId),
        ).subscribe({
          next: setNotes,
          error: () =>
            setError(
              'Notes couldn’t be searched. You can still navigate between sections.',
            ),
        });
        unsubscribe = () => subscription.unsubscribe();
      })
      .catch(() => setError('Notes couldn’t be searched.'));
    return () => {
      closed = true;
      unsubscribe?.();
    };
  }, [workspace.workspaceId]);

  const term = query.trim().toLocaleLowerCase();
  const base = [
    ...navigationCommands.map((item) => ({
      ...item,
      label: item.path === '/search' ? 'Search notes' : item.label,
    })),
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
  const commands = [
    ...base.filter(({ label }) => label.toLocaleLowerCase().includes(term)),
    ...matches,
  ];
  const selected = Math.min(active, Math.max(0, commands.length - 1));

  function optionId(index: number) {
    return listId + '-' + index;
  }

  async function choose(path: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      await flushPendingEdits();
      if (path === 'new-note') {
        const { notesRepository } =
          await import('../features/notes/notes-repository');
        const note = await notesRepository.create(workspace.workspaceId);
        onClose();
        void navigate('/notes/' + note.noteId, { state: { focusTitle: true } });
      } else {
        onClose();
        void navigate(path);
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
      <label className={styles.visuallyHidden} htmlFor={listId + '-filter'}>
        Find a section or note
      </label>
      <input
        ref={input}
        id={listId + '-filter'}
        className={styles.paletteInput}
        value={query}
        placeholder="Find a section or note"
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
          No sections match. Try a different section or note title.
        </p>
      )}
    </Dialog>
  );
}
