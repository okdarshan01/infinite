import { tabDraftPrefix } from '../../db/workspace-identifiers';
import type { Note } from '../../db/models';
import { registerPendingEdits } from '../../app/pending-edits';
import { normalizeDocument } from './note-document';
import { NoteConflict } from './notes-repository';
import type { NoteDraft } from './notes-repository';

const debounceMs = 300;
const retries = [600, 1200, 2400, 5000];
// Preserve the pre-rename namespace so pending edits can still recover on reload.

const pendingNotes = new Map<string, NoteAutosave>();

interface DraftCheckpoint extends NoteDraft {
  revision: number;
}

interface SaveState {
  draft: NoteDraft;
  saved: Note | undefined;
  status: 'saved' | 'saving' | 'retrying' | 'quota' | 'conflict';
  changedElsewhere: boolean;
}

function draftOf(note: Note): NoteDraft {
  return { title: note.title, bodyJson: note.bodyJson };
}

function sameDraft(left: NoteDraft, right: NoteDraft) {
  return (
    left.title === right.title &&
    JSON.stringify(normalizeDocument(left.bodyJson)) ===
      JSON.stringify(normalizeDocument(right.bodyJson))
  );
}

function recoveryKey(workspaceId: string, noteId: string) {
  return tabDraftPrefix + workspaceId + ':' + noteId;
}

export function readTabDraft(
  workspaceId: string,
  noteId: string,
): DraftCheckpoint | undefined {
  const memory = pendingNotes.get(recoveryKey(workspaceId, noteId));
  if (memory) return memory.getCheckpoint();
  try {
    const value = JSON.parse(
      sessionStorage.getItem(recoveryKey(workspaceId, noteId)) ?? 'null',
    );
    if (
      !value ||
      typeof value.title !== 'string' ||
      !Number.isSafeInteger(value.revision)
    )
      return;
    return {
      title: value.title,
      revision: value.revision,
      bodyJson: normalizeDocument(value.bodyJson),
    };
  } catch {
    return;
  }
}

export function clearTabDraft(workspaceId: string, noteId: string) {
  try {
    sessionStorage.removeItem(recoveryKey(workspaceId, noteId));
  } catch {
    // The authoritative IndexedDB write may have succeeded while tab storage is unavailable.
  }
}

function isQuotaError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'QuotaExceededError'
  );
}

export class NoteAutosave {
  private state: SaveState;
  private baseline: Note;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retries = 0;
  private running: Promise<boolean> | undefined;
  private observed: { note: Note | undefined } | undefined;
  private listeners = new Set<() => void>();
  private unregister: (() => void) | undefined;
  private mounted = false;

  constructor(
    note: Note,
    private write: (revision: number, draft: NoteDraft) => Promise<Note>,
  ) {
    this.baseline = note;
    const restored = readTabDraft(note.workspaceId, note.noteId);
    const pending =
      restored && !sameDraft(restored, draftOf(note)) ? restored : undefined;
    this.state = {
      saved: note,
      draft: pending ?? draftOf(note),
      status: pending
        ? pending.revision === note.revision && !note.trashedAt
          ? 'saving'
          : 'conflict'
        : 'saved',
      changedElsewhere: false,
    };
  }

  getSnapshot = () => this.state;

  getCheckpoint(): DraftCheckpoint {
    return { ...this.state.draft, revision: this.baseline.revision };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  connect() {
    this.mounted = true;
    this.unregister ??= registerPendingEdits(this.flush);
    if (this.state.status === 'saving') this.schedule(0);
    if (this.state.status === 'saved') this.clearCheckpoint();

    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') void this.flush();
    };
    const flushOnPageHide = () => {
      void this.flush();
    };
    const warnOnUnload = (event: BeforeUnloadEvent) => {
      if (this.state.status === 'saved') return;
      void this.flush();
      event.preventDefault();
    };
    document.addEventListener('visibilitychange', flushWhenHidden);
    window.addEventListener('pagehide', flushOnPageHide);
    window.addEventListener('beforeunload', warnOnUnload);

    return () => {
      this.mounted = false;
      document.removeEventListener('visibilitychange', flushWhenHidden);
      window.removeEventListener('pagehide', flushOnPageHide);
      window.removeEventListener('beforeunload', warnOnUnload);
      void this.flush();
      this.releaseIfClean();
    };
  }

  edit(draft: NoteDraft) {
    this.retries = 0;
    const conflicted = this.state.status === 'conflict';
    this.publish({ draft, status: conflicted ? 'conflict' : 'saving' });
    this.checkpoint();
    if (!conflicted) this.schedule(debounceMs);
  }

  receive(note: Note | undefined) {
    if (this.running) {
      this.observed = { note };
      return;
    }
    if (note && note.revision <= this.baseline.revision) return;
    if (this.state.status === 'saved' && note) {
      this.baseline = note;
      this.publish({
        saved: note,
        draft: draftOf(note),
        changedElsewhere: true,
      });
      return;
    }
    if (this.state.status === 'saved' && !note) {
      this.publish({ saved: undefined, changedElsewhere: false });
      return;
    }
    clearTimeout(this.timer);
    this.publish({ saved: note, status: 'conflict' });
  }

  acknowledge(note: Note) {
    this.receive(note);
    if (this.state.status === 'saved')
      this.publish({ changedElsewhere: false });
  }

  loadSaved() {
    const note = this.state.saved;
    clearTimeout(this.timer);
    if (note) this.baseline = note;
    this.clearCheckpoint();
    this.publish({
      draft: note ? draftOf(note) : this.state.draft,
      status: 'saved',
      changedElsewhere: false,
    });
    this.releaseIfClean();
  }

  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (this.state.status === 'saved') return Promise.resolve(true);
    if (this.state.status === 'conflict') return Promise.resolve(false);
    this.running = this.save().finally(() => {
      this.running = undefined;
      const observed = this.observed;
      this.observed = undefined;
      if (observed) this.receive(observed.note);
      this.releaseIfClean();
    });
    return this.running;
  };

  private async save() {
    while (this.state.status !== 'conflict') {
      const draft = this.state.draft;
      this.publish({ status: 'saving' });
      try {
        const note = await this.write(this.baseline.revision, draft);
        this.baseline = note;
        this.retries = 0;
        if (draft === this.state.draft) {
          this.clearCheckpoint();
          this.publish({ saved: note, status: 'saved' });
          return true;
        }
        this.publish({ saved: note });
        this.checkpoint();
      } catch (error) {
        if (error instanceof NoteConflict) {
          this.publish({ saved: error.saved, status: 'conflict' });
        } else {
          this.publish({ status: isQuotaError(error) ? 'quota' : 'retrying' });
          this.schedule(retries[Math.min(this.retries++, retries.length - 1)]);
        }
        return false;
      }
    }
    return false;
  }

  private checkpoint() {
    const key = recoveryKey(this.baseline.workspaceId, this.baseline.noteId);
    pendingNotes.set(key, this);
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          ...this.state.draft,
          revision: this.baseline.revision,
        }),
      );
    } catch {
      // Edits stay in memory and the unload guard remains active.
    }
  }

  private clearCheckpoint() {
    pendingNotes.delete(
      recoveryKey(this.baseline.workspaceId, this.baseline.noteId),
    );
    clearTabDraft(this.baseline.workspaceId, this.baseline.noteId);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush();
    }, ms);
  }

  private publish(patch: Partial<SaveState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private releaseIfClean() {
    if (!this.mounted && this.state.status === 'saved') {
      this.unregister?.();
      this.unregister = undefined;
    }
  }
}

export function openNoteAutosave(
  note: Note,
  write: (revision: number, draft: NoteDraft) => Promise<Note>,
) {
  return (
    pendingNotes.get(recoveryKey(note.workspaceId, note.noteId)) ??
    new NoteAutosave(note, write)
  );
}
