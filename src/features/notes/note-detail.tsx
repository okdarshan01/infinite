import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Goal, Note, NoteFolder, NoteTag } from '../../db/models';
import { Button } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icons';
import { Menu } from '../../shared/ui/menu';
import { EmptyState } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import { clearTabDraft, openNoteAutosave, readTabDraft } from './note-autosave';
import { displayedTitle, exportNote } from './note-document';
import { notesRepository } from './notes-repository';
import { RichNoteEditor } from './rich-note-editor';
import styles from './notes.module.css';

interface DetailProps {
  workspaceId: string;
  noteId: string;
  note?: Note;
  folders: NoteFolder[];
  tags: NoteTag[];
  goals: Goal[];
  focusTitle: boolean;
  onOpen: (noteId: string) => void;
  onBack: () => void;
}

function downloadNote(
  title: string,
  content: string,
  format: 'markdown' | 'text',
) {
  const filename = displayedTitle(title)
    .replace(/[<>:"/\\|?*]/g, '_')
    .split('')
    .map((character) => (character.charCodeAt(0) < 32 ? '_' : character))
    .join('')
    .slice(0, 100);
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/plain;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + (format === 'markdown' ? '.md' : '.txt');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MissingNote({ workspaceId, noteId, onOpen, onBack }: DetailProps) {
  const checkpoint = readTabDraft(workspaceId, noteId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function recover() {
    if (!checkpoint || busy) return;
    setBusy(true);
    try {
      const note = await notesRepository.create(workspaceId, checkpoint);
      clearTabDraft(workspaceId, noteId);
      onOpen(note.noteId);
    } catch {
      setError(
        'The draft couldn’t be saved. Download a copy to keep your work.',
      );
      setBusy(false);
    }
  }

  return (
    <div className={styles.detailEmpty}>
      <EmptyState
        title="Note not found"
        description={
          checkpoint
            ? 'The saved note is unavailable. Your draft is still in this tab.'
            : 'This note may have been permanently deleted or belongs to another workspace.'
        }
        icon={<Icon name="notes" />}
        action={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={onBack}>
              Back to notes
            </Button>
            {checkpoint && (
              <>
                <Button loading={busy} onClick={() => void recover()}>
                  Save draft as a new note
                </Button>
                <Button
                  variant="quiet"
                  onClick={() =>
                    downloadNote(
                      checkpoint.title,
                      exportNote(checkpoint.title, checkpoint.bodyJson, 'text'),
                      'text',
                    )
                  }
                >
                  Download draft
                </Button>
              </>
            )}
          </div>
        }
      />
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

export function NoteDetail(props: DetailProps) {
  const [initial, setInitial] = useState(props.note);
  useEffect(() => {
    if (props.note) setInitial((current) => current ?? props.note);
  }, [props.note]);

  return initial ? (
    <NoteEditor {...props} initial={initial} />
  ) : (
    <MissingNote {...props} />
  );
}

const statusText = {
  saved: 'Saved',
  saving: 'Saving…',
  retrying: 'Couldn’t save, retrying',
  quota: 'Browser storage is full. Your draft is still here.',
  conflict: 'This note changed in another tab. Your draft is still here.',
};

function NoteEditor({
  initial,
  note,
  folders,
  tags,
  goals,
  focusTitle,
  onOpen,
  onBack,
}: DetailProps & { initial: Note }) {
  const { workspaceId, noteId } = initial;
  const [autosave] = useState(() =>
    openNoteAutosave(initial, (revision, draft) =>
      notesRepository.update(workspaceId, noteId, revision, draft),
    ),
  );
  const { draft, saved, status, changedElsewhere } = useSyncExternalStore(
    autosave.subscribe,
    autosave.getSnapshot,
  );
  const [confirm, setConfirm] = useState<'trash' | 'delete' | 'discard' | null>(
    null,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const showToast = useToast();
  const title = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => autosave.connect(), [autosave]);
  useEffect(() => autosave.receive(note), [autosave, note]);
  useEffect(() => {
    if (focusTitle) title.current?.focus();
  }, [focusTitle]);

  async function action(
    run: (saved: Note) => Promise<Note | void>,
    done?: () => void,
  ) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (!(await autosave.flush()))
        throw new Error('Save or copy your draft first.');
      const current = autosave.getSnapshot().saved;
      if (!current) throw new Error('This note is no longer available.');
      const updated = await run(current);
      if (updated) autosave.acknowledge(updated);
      done?.();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'This change couldn’t be saved. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveDraftAsNew() {
    setError('');
    try {
      const copy = await notesRepository.create(workspaceId, draft);
      autosave.loadSaved();
      onOpen(copy.noteId);
    } catch {
      setError(
        'This draft couldn’t be saved as a new note. Download a copy to keep your work.',
      );
    }
  }

  function duplicate() {
    void action(async (current) => {
      const copy = await notesRepository.create(workspaceId, {
        ...draft,
        title: displayedTitle(draft.title) + ' (copy)',
        folderId: current.folderId,
        tagIds: current.tagIds,
        reviewCopy: Boolean(current.reviewWeekStart || current.reviewCopy),
      });
      onOpen(copy.noteId);
    });
  }

  function finishDestructive() {
    if (confirm === 'discard') {
      autosave.loadSaved();
      setConfirm(null);
      return;
    }
    void action(
      (current) =>
        confirm === 'trash'
          ? notesRepository.trash(workspaceId, noteId, current.revision)
          : notesRepository.deletePermanently(
              workspaceId,
              noteId,
              current.revision,
            ),
      () => {
        setConfirm(null);
        onBack();
        showToast({
          kind: 'success',
          message:
            confirm === 'trash'
              ? 'Note moved to Trash.'
              : 'Note permanently deleted.',
        });
      },
    );
  }

  const exportAs = (mode: 'markdown' | 'text') =>
    downloadNote(
      draft.title,
      exportNote(draft.title, draft.bodyJson, mode),
      mode,
    );
  const trashed = Boolean(saved?.trashedAt && status !== 'conflict');
  const confirmTitle =
    confirm === 'trash'
      ? 'Move note to Trash?'
      : confirm === 'delete'
        ? 'Permanently delete note?'
        : 'Discard your draft?';
  const confirmText =
    confirm === 'trash'
      ? 'You can restore this note from Trash.'
      : confirm === 'delete'
        ? 'This permanently removes the note from this workspace.'
        : 'Liminal will load the saved version from the other tab.';

  if (!saved && status === 'saved') {
    return (
      <div className={styles.detailEmpty}>
        <EmptyState
          title="Note not found"
          description="This note is no longer available in this workspace."
          action={
            <Button variant="secondary" onClick={onBack}>
              Back to notes
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <article className={styles.editor} aria-label="Note">
      <div className={styles.editorTop}>
        <Button variant="quiet" onClick={onBack}>
          Back to notes
        </Button>
        <p role="status" className={styles.saveStatus} data-status={status}>
          {status === 'saved' && changedElsewhere
            ? 'Updated from another tab'
            : statusText[status]}
        </p>
        {!trashed && saved && (
          <Menu
            label="Note actions"
            icon={<Icon name="settings" />}
            items={[
              {
                id: 'pin',
                label: saved.pinned ? 'Unpin note' : 'Pin note',
                disabled: busy,
                onSelect: () =>
                  void action((current) =>
                    notesRepository.pin(
                      workspaceId,
                      noteId,
                      current.revision,
                      !current.pinned,
                    ),
                  ),
              },
              {
                id: 'archive',
                label: saved.archived ? 'Unarchive note' : 'Archive note',
                disabled: busy,
                onSelect: () =>
                  void action((current) =>
                    notesRepository.archive(
                      workspaceId,
                      noteId,
                      current.revision,
                      !current.archived,
                    ),
                  ),
              },
              {
                id: 'duplicate',
                label: 'Duplicate note',
                disabled: busy,
                onSelect: duplicate,
              },
              {
                id: 'markdown',
                label: 'Download Markdown',
                onSelect: () => exportAs('markdown'),
              },
              {
                id: 'text',
                label: 'Download plain text',
                onSelect: () => exportAs('text'),
              },
              {
                id: 'trash',
                label: 'Move to Trash',
                disabled: busy,
                onSelect: () => setConfirm('trash'),
              },
            ]}
          />
        )}
      </div>

      {error && !confirm && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {status === 'retrying' || status === 'quota' ? (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => void autosave.flush()}>
            Retry save
          </Button>
          <Button variant="quiet" onClick={() => exportAs('text')}>
            Download draft
          </Button>
        </div>
      ) : null}
      {status === 'conflict' && (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => void saveDraftAsNew()}>
            Save draft as a new note
          </Button>
          <Button variant="quiet" onClick={() => exportAs('text')}>
            Download draft
          </Button>
          {saved && (
            <Button variant="quiet" onClick={() => setConfirm('discard')}>
              Load saved version
            </Button>
          )}
        </div>
      )}

      {trashed ? (
        <>
          <h2>{displayedTitle(draft.title)}</h2>
          <p className={styles.trashBody}>
            {saved?.plainText || 'This note has no body text.'}
          </p>
          <div className={styles.actions}>
            <Button
              loading={busy}
              onClick={() =>
                void action((current) =>
                  notesRepository.restore(
                    workspaceId,
                    noteId,
                    current.revision,
                  ),
                )
              }
            >
              Restore note
            </Button>
            <Button variant="danger" onClick={() => setConfirm('delete')}>
              Delete permanently
            </Button>
          </div>
        </>
      ) : (
        <>
          <label className={styles.title}>
            <span className={styles.srOnly}>Note title</span>
            <input
              ref={title}
              type="text"
              value={draft.title}
              placeholder="Untitled note"
              maxLength={160}
              disabled={busy}
              onChange={(event) =>
                autosave.edit({
                  ...autosave.getSnapshot().draft,
                  title: event.target.value,
                })
              }
            />
          </label>
          <div className={styles.metadata}>
            {folders.length > 0 && (
              <label>
                Folder
                <select
                  aria-label="Note folder"
                  value={saved?.folderId ?? ''}
                  disabled={busy || !saved}
                  onChange={(event) => {
                    const folderId = event.target.value || null;
                    void action((current) =>
                      notesRepository.moveToFolder(
                        workspaceId,
                        noteId,
                        current.revision,
                        folderId,
                      ),
                    );
                  }}
                >
                  <option value="">Unfiled</option>
                  {folders.map((folder) => (
                    <option key={folder.folderId} value={folder.folderId}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(goals.length > 0 || saved?.goalId) && (
              <label>
                Goal
                <select
                  aria-label="Linked goal"
                  value={saved?.goalId ?? ''}
                  disabled={busy || !saved}
                  onChange={(event) => {
                    const goalId = event.target.value || undefined;
                    void action((current) =>
                      notesRepository.setGoal(
                        workspaceId,
                        noteId,
                        current.revision,
                        goalId,
                      ),
                    );
                  }}
                >
                  <option value="">No goal</option>
                  {saved?.goalId &&
                    !goals.some((goal) => goal.goalId === saved.goalId) && (
                      <option value={saved.goalId}>Unavailable goal</option>
                    )}
                  {goals.map((goal) => (
                    <option key={goal.goalId} value={goal.goalId}>
                      {goal.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {tags.length > 0 && (
              <details className={styles.tagControl}>
                <summary>
                  Tags
                  {saved?.tagIds.length ? ' (' + saved.tagIds.length + ')' : ''}
                </summary>
                <fieldset>
                  <legend className={styles.srOnly}>Tags on this note</legend>
                  {tags.map((tag) => (
                    <label key={tag.tagId}>
                      <input
                        type="checkbox"
                        checked={Boolean(saved?.tagIds.includes(tag.tagId))}
                        disabled={busy || !saved}
                        onChange={(event) => {
                          const enabled = event.target.checked;
                          void action((current) =>
                            notesRepository.setTag(
                              workspaceId,
                              noteId,
                              current.revision,
                              tag.tagId,
                              enabled,
                            ),
                          );
                        }}
                      />
                      <span className={styles.chip} data-color={tag.color}>
                        {tag.name}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </details>
            )}
          </div>
          {saved?.source && (
            <p className={styles.source}>
              From {saved.source.pdfTitle}, page {saved.source.page}
            </p>
          )}
          <RichNoteEditor
            body={draft.bodyJson}
            onChange={(bodyJson) =>
              autosave.edit({ ...autosave.getSnapshot().draft, bodyJson })
            }
          />
        </>
      )}
      <Dialog
        open={Boolean(confirm)}
        title={confirmTitle}
        onClose={() => setConfirm(null)}
        initialFocus={cancel}
        dismissible={!busy}
      >
        <p>{confirmText}</p>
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
            onClick={() => setConfirm(null)}
          >
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={finishDestructive}>
            {confirm === 'trash'
              ? 'Move to Trash'
              : confirm === 'delete'
                ? 'Delete permanently'
                : 'Discard draft'}
          </Button>
        </div>
      </Dialog>
    </article>
  );
}
