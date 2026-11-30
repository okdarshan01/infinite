import { useState } from 'react';
import { flushPendingEdits } from '../../app/pending-edits';
import type { Goal, Note } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import { useLocalToday } from '../../shared/lib/use-local-today';
import { Button } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { useToast } from '../../shared/ui/toast';
import { GoalForm } from '../goals/goal-form';
import { notesRepository } from '../notes/notes-repository';
import styles from './coach.module.css';

export function CoachReplyActions({
  text,
  workspaceId,
}: {
  text: string;
  workspaceId: string;
}) {
  const [dialog, setDialog] = useState<
    { notes: Note[] } | { parents: Goal[] }
  >();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const today = useLocalToday();

  async function open(action: 'notes' | 'goals') {
    setBusy(true);
    setError('');
    try {
      if (action === 'notes') {
        const notes = await notesRepository.list(workspaceId);
        setSelected(notes[0]?.noteId ?? '');
        setDialog({ notes });
      } else {
        const goals = await planningRepository.goals(workspaceId);
        setDialog({ parents: goals.filter((goal) => !goal.parentGoalId) });
      }
    } catch {
      setError('This action couldn’t open. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveNote() {
    setBusy(true);
    setError('');
    try {
      await flushPendingEdits();
      const blocks = text.split(/\r?\n/).map((line) => ({
        type: 'paragraph',
        content: line ? [{ type: 'text', text: line }] : [],
      }));
      await notesRepository.appendToNote(
        workspaceId,
        selected,
        blocks,
        'Growth Coach reply',
      );
      setDialog(undefined);
      toast({ message: 'Reply saved to your note.', kind: 'success' });
    } catch {
      setError(
        'The reply couldn’t be saved. Check that the note is available and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.actions}>
        <Button
          variant="quiet"
          onClick={() => {
            setError('');
            void Promise.resolve()
              .then(() => navigator.clipboard.writeText(text))
              .then(
                () => toast({ message: 'Reply copied.', kind: 'success' }),
                () =>
                  setError(
                    'Clipboard access is unavailable. You can select and copy the reply.',
                  ),
              );
          }}
        >
          Copy reply
        </Button>
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() => void open('notes')}
        >
          Save to a note
        </Button>
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() => void open('goals')}
        >
          Turn into a goal
        </Button>
      </div>
      {error && !dialog && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {dialog && 'notes' in dialog && (
        <Dialog
          open
          title="Save to a note"
          onClose={() => setDialog(undefined)}
          dismissible={!busy}
        >
          <div className={styles.stack}>
            <p>
              The reply will be appended to the note with a Growth Coach source
              label.
            </p>
            {dialog.notes.length ? (
              <label className={styles.field}>
                Choose a note
                <select
                  value={selected}
                  onChange={(event) => setSelected(event.target.value)}
                >
                  {dialog.notes.map((note) => (
                    <option key={note.noteId} value={note.noteId}>
                      {note.title || 'Untitled note'}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>Create a note first, then return to this reply.</p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <div className={styles.actions}>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setDialog(undefined)}
              >
                Cancel
              </Button>
              {dialog.notes.length > 0 && (
                <Button loading={busy} onClick={() => void saveNote()}>
                  Append reply
                </Button>
              )}
            </div>
          </div>
        </Dialog>
      )}
      {dialog && 'parents' in dialog && (
        <GoalForm
          today={today}
          parents={dialog.parents}
          prefill={{
            title:
              text
                .split(/\r?\n/)
                .find((line) => line.trim())
                ?.trim()
                .slice(0, 160) ?? '',
            description: text.slice(0, 4000),
          }}
          close={() => setDialog(undefined)}
          save={async (draft) => {
            await planningRepository.saveGoal(workspaceId, draft);
            toast({ message: 'Goal created.', kind: 'success' });
          }}
        />
      )}
    </>
  );
}
