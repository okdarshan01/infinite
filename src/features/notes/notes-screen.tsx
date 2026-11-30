import { liveQuery } from 'dexie';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { flushPendingEdits } from '../../app/pending-edits';
import { useSettings } from '../../app/settings-context';
import type { Note, NoteFolder, NoteTag, TagColor } from '../../db/models';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icons';
import { EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import { NoteDetail } from './note-detail';
import { displayedTitle } from './note-document';
import { notePreview, selectNotes, textParts } from './note-search';
import type { NoteFilter, NoteSort } from './note-search';
import { notesRepository, tagColors } from './notes-repository';
import styles from './notes.module.css';

const pageSize = 60;
const rootViews = [
  { kind: 'all', label: 'All notes' },
  { kind: 'pinned', label: 'Pinned' },
  { kind: 'archived', label: 'Archived' },
  { kind: 'trash', label: 'Trash' },
] as const;
const sortOptions = [
  { value: 'updated', label: 'Last updated' },
  { value: 'created', label: 'Date created' },
  { value: 'title', label: 'Title' },
] as const;
const colors: Record<TagColor, string> = {
  accent: 'Green',
  neutral: 'Ink',
  quiet: 'Muted',
};

type Organizing =
  { kind: 'folder'; item?: NoteFolder } | { kind: 'tag'; item?: NoteTag };
type Confirmation =
  | { kind: 'folder'; item: NoteFolder }
  | { kind: 'tag'; item: NoteTag }
  | { kind: 'trash'; notes: readonly Note[] };

type NotesData = Awaited<ReturnType<typeof readNotes>>;
async function readNotes(workspaceId: string) {
  const [notes, folders, tags, goals] = await Promise.all([
    notesRepository.all(workspaceId),
    notesRepository.folders(workspaceId),
    notesRepository.tags(workspaceId),
    notesRepository.goals(workspaceId),
  ]);
  return {
    notes,
    folders: folders.sort((a, b) => a.name.localeCompare(b.name)),
    tags: tags.sort((a, b) => a.name.localeCompare(b.name)),
    goals,
  };
}

function Highlighted({ value, query }: { value: string; query: string }) {
  return textParts(value, query).map((part, index) =>
    part.match ? <mark key={index}>{part.text}</mark> : part.text,
  );
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function noteTime(updatedAt: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(updatedAt)) / 60_000),
  );
  if (!Number.isFinite(minutes) || !minutes) return 'Just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
  return relative.format(-Math.floor(minutes / 1440), 'day');
}

function selectRow(event: KeyboardEvent<HTMLUListElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const links = [...event.currentTarget.querySelectorAll('a')];
  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (index < 0) return;
  event.preventDefault();
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? links.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) %
          links.length;
  links[next].focus();
}

function NotesRail({
  view,
  filters,
  folders,
  tags,
  onFilter,
  onManage,
}: {
  view: NoteFilter;
  filters: typeof rootViews;
  folders: NoteFolder[];
  tags: NoteTag[];
  onFilter: (filter: NoteFilter) => void;
  onManage: (dialog: Organizing) => void;
}) {
  const active = (kind: 'folder' | 'tag', id: string) =>
    view.kind === kind && view.id === id;
  function folderRow(folder: NoteFolder, nested = false) {
    return (
      <li key={folder.folderId} className={nested ? styles.nested : undefined}>
        <button
          type="button"
          aria-pressed={active('folder', folder.folderId)}
          onClick={() => onFilter({ kind: 'folder', id: folder.folderId })}
        >
          {folder.name}
        </button>
        {active('folder', folder.folderId) && (
          <button
            className={styles.editFilter}
            type="button"
            aria-label={'Edit folder ' + folder.name}
            onClick={() => onManage({ kind: 'folder', item: folder })}
          >
            Edit
          </button>
        )}
      </li>
    );
  }

  return (
    <nav className={styles.rail} aria-label="Note filters">
      <ul>
        {filters.map(({ kind, label }) => (
          <li key={kind}>
            <button
              type="button"
              aria-pressed={view.kind === kind}
              onClick={() => onFilter({ kind })}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.railHeading}>
        <h2>Folders</h2>
        <button
          type="button"
          onClick={() => onManage({ kind: 'folder' })}
          aria-label="Add folder"
        >
          Add
        </button>
      </div>
      <ul aria-label="Folders">
        {folders
          .filter((folder) => !folder.parentId)
          .flatMap((folder) => [
            folderRow(folder),
            ...folders
              .filter((child) => child.parentId === folder.folderId)
              .map((child) => folderRow(child, true)),
          ])}
      </ul>
      <div className={styles.railHeading}>
        <h2>Tags</h2>
        <button
          type="button"
          onClick={() => onManage({ kind: 'tag' })}
          aria-label="Add tag"
        >
          Add
        </button>
      </div>
      <ul aria-label="Tags">
        {tags.map((tag) => (
          <li key={tag.tagId}>
            <button
              type="button"
              aria-pressed={active('tag', tag.tagId)}
              onClick={() => onFilter({ kind: 'tag', id: tag.tagId })}
            >
              <span className={styles.chip} data-color={tag.color}>
                {tag.name}
              </span>
            </button>
            {active('tag', tag.tagId) && (
              <button
                className={styles.editFilter}
                type="button"
                aria-label={'Edit tag ' + tag.name}
                onClick={() => onManage({ kind: 'tag', item: tag })}
              >
                Edit
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ManageDialog({
  dialog,
  folders,
  workspaceId,
  onClose,
  onDelete,
}: {
  dialog: Organizing;
  folders: NoteFolder[];
  workspaceId: string;
  onClose: () => void;
  onDelete: (confirmation: Confirmation) => void;
}) {
  const [name, setName] = useState(dialog.item?.name ?? '');
  const [parent, setParent] = useState('');
  const [color, setColor] = useState<TagColor>(
    dialog.kind === 'tag' ? (dialog.item?.color ?? 'accent') : 'accent',
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const focus = useRef<HTMLInputElement>(null);
  const title = (dialog.item ? 'Rename ' : 'New ') + dialog.kind;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (!(await flushPendingEdits()))
        throw new Error('Save or copy your note draft first.');
      if (dialog.kind === 'folder')
        await notesRepository.saveFolder(
          workspaceId,
          name,
          parent || null,
          dialog.item?.folderId,
        );
      else
        await notesRepository.saveTag(
          workspaceId,
          name,
          color,
          dialog.item?.tagId,
        );
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'This change couldn’t be saved. Try again.',
      );
      setBusy(false);
    }
  }

  function askToDelete() {
    if (dialog.kind === 'folder' && dialog.item)
      onDelete({ kind: 'folder', item: dialog.item });
    if (dialog.kind === 'tag' && dialog.item)
      onDelete({ kind: 'tag', item: dialog.item });
  }

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      initialFocus={focus}
      dismissible={!busy}
    >
      <form
        className={styles.manageForm}
        onSubmit={(event) => void save(event)}
      >
        <Input
          ref={focus}
          label={dialog.kind === 'folder' ? 'Folder name' : 'Tag name'}
          value={name}
          required
          maxLength={60}
          disabled={busy}
          error={error}
          onChange={(event) => {
            setError('');
            setName(event.target.value);
          }}
        />
        {dialog.kind === 'folder' &&
          !dialog.item &&
          folders.some((folder) => !folder.parentId) && (
            <label>
              Parent folder
              <select
                value={parent}
                disabled={busy}
                onChange={(event) => setParent(event.target.value)}
              >
                <option value="">None</option>
                {folders
                  .filter((folder) => !folder.parentId)
                  .map((folder) => (
                    <option key={folder.folderId} value={folder.folderId}>
                      {folder.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        {dialog.kind === 'tag' && (
          <label>
            Tag color
            <select
              value={color}
              disabled={busy}
              onChange={(event) => setColor(event.target.value as TagColor)}
            >
              {tagColors.map((key) => (
                <option key={key} value={key}>
                  {colors[key]}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={styles.dialogActions}>
          {dialog.item && (
            <Button variant="danger" disabled={busy} onClick={askToDelete}>
              Delete {dialog.kind}
            </Button>
          )}
          <Button variant="quiet" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {dialog.item ? 'Save changes' : 'Create ' + dialog.kind}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveDialog({
  value,
  workspaceId,
  close,
  finish,
}: {
  value: Confirmation;
  workspaceId: string;
  close: () => void;
  finish: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title =
    value.kind === 'trash' ? 'Empty Trash?' : 'Delete ' + value.kind + '?';
  const description =
    value.kind === 'folder'
      ? 'Notes in this folder move to Unfiled. Any subfolders move to the top level with their notes.'
      : value.kind === 'tag'
        ? 'This removes the tag from every note. The notes stay where they are.'
        : 'This permanently deletes ' +
          value.notes.length +
          (value.notes.length === 1 ? ' note.' : ' notes.');

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!(await flushPendingEdits()))
        throw new Error('Save or copy your note draft first.');
      if (value.kind === 'folder')
        await notesRepository.deleteFolder(workspaceId, value.item.folderId);
      else if (value.kind === 'tag')
        await notesRepository.deleteTag(workspaceId, value.item.tagId);
      else await notesRepository.emptyTrash(workspaceId, value.notes);
      finish();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'This change couldn’t be saved. Try again.',
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      title={title}
      initialFocus={cancel}
      onClose={close}
      dismissible={!busy}
    >
      <p>{description}</p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.dialogActions}>
        <Button
          ref={cancel}
          variant="secondary"
          disabled={busy}
          onClick={close}
        >
          Cancel
        </Button>
        <Button variant="danger" loading={busy} onClick={() => void remove()}>
          {value.kind === 'trash' ? 'Empty Trash' : 'Delete ' + value.kind}
        </Button>
      </div>
    </Dialog>
  );
}

export default function NotesScreen({
  searchOnly = false,
  searchResults,
}: {
  searchOnly?: boolean;
  searchResults?: (query: string) => ReactNode;
}) {
  const { workspace } = useSettings();
  return (
    <NotesWorkspace
      key={workspace.workspaceId}
      workspaceId={workspace.workspaceId}
      searchOnly={searchOnly}
      searchResults={searchResults}
    />
  );
}

function NotesWorkspace({
  workspaceId,
  searchOnly,
  searchResults,
}: {
  workspaceId: string;
  searchOnly: boolean;
  searchResults?: (query: string) => ReactNode;
}) {
  const { noteId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const showToast = useToast();
  const search = useRef<HTMLInputElement>(null);
  const creating = useRef(false);
  const [data, setData] = useState<NotesData>();
  const [error, setError] = useState(false);
  const [load, setLoad] = useState(0);
  const [filter, setFilter] = useState<NoteFilter>({ kind: 'all' });
  const [sort, setSort] = useState<NoteSort>('updated');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [visible, setVisible] = useState(pageSize);
  const [browse, setBrowse] = useState(false);
  const [organize, setOrganize] = useState<Organizing | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [newNoteBusy, setNewNoteBusy] = useState(false);

  useEffect(() => {
    const subscription = liveQuery(() => readNotes(workspaceId)).subscribe({
      next: setData,
      error: () => setError(true),
    });
    return () => subscription.unsubscribe();
  }, [workspaceId, load]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 75);
    return () => clearTimeout(timer);
  }, [query]);

  const loaded = data !== undefined;
  useEffect(() => {
    if (loaded && (searchOnly || location.state?.focusSearch))
      search.current?.focus();
  }, [searchOnly, location.key, location.state, loaded]);

  const notes = useMemo(
    () =>
      selectNotes(data?.notes ?? [], { view: filter, sort, query: debounced }),
    [data?.notes, filter, sort, debounced],
  );
  const recent = useMemo(
    () => selectNotes(data?.notes ?? []).slice(0, 4),
    [data?.notes],
  );
  const tagsById = useMemo(
    () => new Map(data?.tags.map((tag) => [tag.tagId, tag])),
    [data?.tags],
  );

  async function createNote() {
    if (creating.current) return;
    creating.current = true;
    setNewNoteBusy(true);
    try {
      await flushPendingEdits();
      const note = await notesRepository.create(workspaceId, {
        folderId: filter.kind === 'folder' ? filter.id : null,
        tagIds: filter.kind === 'tag' ? [filter.id] : [],
      });
      if (
        filter.kind === 'archived' ||
        filter.kind === 'trash' ||
        filter.kind === 'pinned'
      )
        setFilter({ kind: 'all' });
      setQuery('');
      setDebounced('');
      void navigate('/notes/' + note.noteId, { state: { focusTitle: true } });
    } catch {
      showToast({
        kind: 'error',
        message:
          'Liminal couldn’t create a note. Check your browser storage and try again.',
      });
    } finally {
      creating.current = false;
      setNewNoteBusy(false);
    }
  }

  const createShortcut = useRef(createNote);
  useEffect(() => {
    createShortcut.current = createNote;
  });
  useEffect(() => {
    if (searchOnly) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 'n' ||
        document.querySelector('dialog[open]')
      )
        return;
      event.preventDefault();
      void createShortcut.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOnly]);

  function choose(filter: NoteFilter) {
    setFilter(filter);
    setVisible(pageSize);
    setBrowse(false);
  }

  async function openNote(id: string) {
    if (id === noteId) return;
    await flushPendingEdits();
    void navigate('/notes/' + id);
  }

  async function back() {
    await flushPendingEdits();
    void navigate('/notes');
  }

  if (error)
    return (
      <EmptyState
        title="Notes couldn’t open"
        description="Check browser storage and try again."
        icon={<Icon name="info" />}
        action={
          <Button
            onClick={() => {
              setError(false);
              setLoad((previous) => previous + 1);
            }}
          >
            Try again
          </Button>
        }
      />
    );
  if (!data) return <Skeleton label="Opening notes" />;

  const viewName =
    filter.kind === 'folder'
      ? data.folders.find((item) => item.folderId === filter.id)?.name
      : filter.kind === 'tag'
        ? data.tags.find((item) => item.tagId === filter.id)?.name
        : rootViews.find((item) => item.kind === filter.kind)?.label;
  const rail = (
    <NotesRail
      view={filter}
      filters={rootViews}
      folders={data.folders}
      tags={data.tags}
      onFilter={choose}
      onManage={(dialog) => {
        setBrowse(false);
        setOrganize(dialog);
      }}
    />
  );
  const emptyTitle = debounced.trim()
    ? 'No matching notes'
    : filter.kind === 'trash'
      ? 'Trash is empty'
      : filter.kind === 'archived'
        ? 'No archived notes'
        : filter.kind === 'pinned'
          ? 'No pinned notes'
          : filter.kind === 'folder' || filter.kind === 'tag'
            ? 'No notes here yet'
            : 'No notes yet';
  const emptyCopy = debounced.trim()
    ? 'Try a different word from the title or note text.'
    : filter.kind === 'trash'
      ? 'Notes you move to Trash will appear here.'
      : filter.kind === 'pinned'
        ? 'Pin a note to keep it near the top of your list.'
        : filter.kind === 'archived'
          ? 'Archived notes stay here until you need them again.'
          : filter.kind === 'tag'
            ? 'Assign this tag in the editor to bring notes together.'
            : 'Start with something you want to remember.';
  const selected = data.notes.find((note) => note.noteId === noteId);
  const allTrash = data.notes.filter((note) => note.trashedAt);

  return (
    <div
      className={styles.workspace}
      data-detail={noteId ? 'true' : undefined}
      data-search={searchOnly ? 'true' : undefined}
    >
      {!searchOnly && <div className={styles.desktopRail}>{rail}</div>}
      <section
        className={styles.list}
        aria-label={
          searchOnly
            ? searchResults
              ? 'Workspace search results'
              : 'Note search results'
            : 'Notes list'
        }
      >
        <div className={styles.listHeader}>
          <h2>
            {searchOnly
              ? searchResults
                ? 'Search workspace'
                : 'Search notes'
              : (viewName ?? 'Notes')}
          </h2>
          <Button onClick={() => void createNote()} loading={newNoteBusy}>
            New note
          </Button>
        </div>
        <label className={styles.search}>
          <span className={styles.srOnly}>
            {searchResults ? 'Search workspace' : 'Search notes'}
          </span>
          <Icon name="search" size={18} />
          <input
            ref={search}
            type="search"
            value={query}
            placeholder={searchResults ? 'Find saved work' : 'Find a note'}
            onChange={(event) => {
              setQuery(event.target.value);
              setVisible(pageSize);
            }}
          />
        </label>
        <div className={styles.listTools}>
          {!searchOnly && (
            <Button
              className={styles.browse}
              variant="secondary"
              onClick={() => setBrowse(true)}
            >
              Browse
            </Button>
          )}
          <label>
            <span className={styles.srOnly}>Sort notes</span>
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as NoteSort);
                setVisible(pageSize);
              }}
            >
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {filter.kind === 'trash' && allTrash.length > 0 && (
            <Button
              variant="quiet"
              onClick={() => setConfirm({ kind: 'trash', notes: allTrash })}
            >
              Empty Trash
            </Button>
          )}
        </div>
        {notes.length ? (
          <>
            <ul
              className={styles.noteItems}
              aria-label="Notes results"
              onKeyDown={selectRow}
            >
              {notes.slice(0, visible).map((note) => {
                const preview =
                  note.reviewWeekStart || note.reviewCopy
                    ? 'Weekly Review note'
                    : notePreview(note.plainText, debounced);
                return (
                  <li key={note.noteId}>
                    <Link
                      to={'/notes/' + note.noteId}
                      className={styles.noteLink}
                      aria-current={noteId === note.noteId ? 'page' : undefined}
                      onClick={(event) => {
                        if (
                          event.button ||
                          event.metaKey ||
                          event.ctrlKey ||
                          event.altKey ||
                          event.shiftKey
                        )
                          return;
                        event.preventDefault();
                        void openNote(note.noteId);
                      }}
                    >
                      <strong>
                        <Highlighted
                          value={displayedTitle(note.title)}
                          query={debounced}
                        />
                      </strong>
                      {preview && (
                        <span className={styles.preview}>
                          <Highlighted value={preview} query={debounced} />
                        </span>
                      )}
                      <span className={styles.noteMeta}>
                        <time dateTime={note.updatedAt}>
                          {noteTime(note.updatedAt)}
                        </time>
                        {note.pinned && (
                          <span className={styles.pinned}>Pinned</span>
                        )}
                      </span>
                      {note.tagIds.length > 0 && (
                        <span className={styles.chips}>
                          {note.tagIds.flatMap((id) => {
                            const tag = tagsById.get(id);
                            return tag
                              ? [
                                  <span
                                    key={id}
                                    className={styles.chip}
                                    data-color={tag.color}
                                  >
                                    {tag.name}
                                  </span>,
                                ]
                              : [];
                          })}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
            {visible < notes.length && (
              <Button
                variant="secondary"
                onClick={() => setVisible((count) => count + pageSize)}
              >
                Show more notes
              </Button>
            )}
          </>
        ) : (
          <div className={styles.emptyList}>
            <EmptyState
              title={emptyTitle}
              description={emptyCopy}
              action={
                debounced.trim() ? (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setQuery('');
                      setDebounced('');
                      search.current?.focus();
                    }}
                  >
                    Clear search
                  </Button>
                ) : filter.kind !== 'all' ? (
                  <Button
                    variant="quiet"
                    onClick={() => choose({ kind: 'all' })}
                  >
                    Show all notes
                  </Button>
                ) : undefined
              }
            />
          </div>
        )}
        {searchOnly && searchResults?.(debounced)}
      </section>
      {!searchOnly && (
        <div className={styles.detail}>
          {noteId ? (
            <NoteDetail
              key={noteId}
              workspaceId={workspaceId}
              noteId={noteId}
              note={selected}
              folders={data.folders}
              tags={data.tags}
              goals={data.goals}
              focusTitle={location.state?.focusTitle === true}
              onOpen={(id) => {
                void navigate('/notes/' + id, { state: { focusTitle: true } });
              }}
              onBack={() => void back()}
            />
          ) : (
            <div className={styles.detailEmpty}>
              <EmptyState
                title="Recent notes"
                description={
                  recent.length
                    ? 'Pick up where you left off.'
                    : 'New notes will appear here.'
                }
                icon={<Icon name="notes" size={24} />}
              />
              {recent.length > 0 && (
                <ul className={styles.recent}>
                  {recent.map((note) => (
                    <li key={note.noteId}>
                      <Link to={'/notes/' + note.noteId}>
                        {displayedTitle(note.title)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      <Dialog
        open={browse}
        title="Browse notes"
        onClose={() => setBrowse(false)}
      >
        {rail}
      </Dialog>
      {organize && (
        <ManageDialog
          dialog={organize}
          folders={data.folders}
          workspaceId={workspaceId}
          onClose={() => setOrganize(null)}
          onDelete={(value) => {
            setOrganize(null);
            setConfirm(value);
          }}
        />
      )}
      {confirm && (
        <RemoveDialog
          value={confirm}
          workspaceId={workspaceId}
          close={() => setConfirm(null)}
          finish={() => {
            if (confirm.kind !== 'trash') setFilter({ kind: 'all' });
            if (
              confirm.kind === 'trash' &&
              confirm.notes.some((note) => note.noteId === noteId)
            )
              void navigate('/notes');
            setConfirm(null);
          }}
        />
      )}
    </div>
  );
}
