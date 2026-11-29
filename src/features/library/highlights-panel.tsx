import { useId, useState } from 'react';
import type {
  Highlight,
  HighlightTone,
  Note,
  PageRectangle,
} from '../../db/models';
import { Button, Input, Textarea } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { displayedTitle } from '../notes/note-document';
import { libraryError, tones } from './library-domain';
import styles from './reader.module.css';

export function HighlightsPanel({
  highlights,
  current,
  jump,
  update,
  remove,
  send,
  download,
}: {
  highlights: Highlight[];
  current?: string;
  jump: (highlight: Highlight) => void;
  update: (
    id: string,
    patch: Partial<Pick<Highlight, 'comment' | 'tone'>>,
  ) => Promise<boolean>;
  remove: (id: string) => void;
  send: (entries: Highlight[]) => void;
  download: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const groups = Map.groupBy(
    [...highlights].sort(
      (a, b) => a.page - b.page || a.textRange.start - b.textRange.start,
    ),
    (highlight) => highlight.page,
  );
  const batch = highlights.filter((entry) =>
    selected.includes(entry.highlightId),
  );
  return (
    <section className={styles.panel} aria-label="Highlights">
      <h3>Highlights</h3>
      {highlights.length ? (
        <>
          <div className={styles.actions}>
            <Button
              variant="secondary"
              disabled={!batch.length}
              onClick={() => send(batch)}
            >
              Send selected to note
            </Button>
            <Button variant="quiet" onClick={download}>
              Export Markdown
            </Button>
          </div>
          {[...groups].map(([page, entries]) => (
            <section key={page}>
              <h4>Page {page}</h4>
              <ul className={styles.highlightList}>
                {entries.map((entry) => (
                  <HighlightEntry
                    key={entry.highlightId}
                    entry={entry}
                    selected={selected.includes(entry.highlightId)}
                    active={current === entry.highlightId}
                    toggle={(checked) =>
                      setSelected((all) =>
                        checked
                          ? [...all, entry.highlightId]
                          : all.filter((id) => id !== entry.highlightId),
                      )
                    }
                    jump={() => jump(entry)}
                    update={(patch) => update(entry.highlightId, patch)}
                    remove={() => remove(entry.highlightId)}
                    send={() => send([entry])}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <p>Select text on a page and choose a color to keep a passage here.</p>
      )}
    </section>
  );
}

function HighlightEntry({
  entry,
  active,
  selected,
  toggle,
  jump,
  update,
  remove,
  send,
}: {
  entry: Highlight;
  active: boolean;
  selected: boolean;
  toggle: (checked: boolean) => void;
  jump: () => void;
  update: (
    patch: Partial<Pick<Highlight, 'comment' | 'tone'>>,
  ) => Promise<boolean>;
  remove: () => void;
  send: () => void;
}) {
  const [comment, setComment] = useState<string>();
  const [saving, setSaving] = useState(false);
  const selectionId = useId();
  return (
    <li data-current={active || undefined}>
      <div className={styles.actions}>
        <label htmlFor={selectionId}>
          <input
            id={selectionId}
            type="checkbox"
            checked={selected}
            onChange={(event) => toggle(event.target.checked)}
          />
          <span className={styles.srOnly}>
            Select highlight “{entry.quote.slice(0, 70)}”
          </span>
        </label>
        <span
          className={styles.swatch}
          data-tone={entry.tone}
          aria-hidden="true"
        />
        <label>
          <span className={styles.srOnly}>Highlight color</span>
          <select
            value={entry.tone}
            onChange={(event) =>
              void update({ tone: event.target.value as HighlightTone })
            }
          >
            {Object.entries(tones).map(([tone, label]) => (
              <option key={tone} value={tone}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <blockquote>{entry.quote}</blockquote>
      {entry.comment && comment === undefined && (
        <p className={styles.comment}>{entry.comment}</p>
      )}
      {comment !== undefined && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (saving) return;
            setSaving(true);
            void update({ comment: comment.trim() || undefined })
              .then((ok) => {
                if (ok) setComment(undefined);
              })
              .finally(() => setSaving(false));
          }}
        >
          <Textarea
            label="Comment"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={2000}
            rows={3}
          />
          <div className={styles.actions}>
            <Button type="submit" variant="secondary" loading={saving}>
              Save comment
            </Button>
            <Button
              variant="quiet"
              disabled={saving}
              onClick={() => setComment(undefined)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <div className={styles.actions}>
        <Button variant="quiet" onClick={jump}>
          Go to passage
        </Button>
        {comment === undefined && (
          <Button
            variant="quiet"
            onClick={() => setComment(entry.comment ?? '')}
          >
            {entry.comment ? 'Edit comment' : 'Add comment'}
          </Button>
        )}
        <Button variant="secondary" onClick={send}>
          Send to note
        </Button>
        <Button variant="quiet" onClick={remove}>
          Delete highlight
        </Button>
      </div>
    </li>
  );
}

export function SendToNote({
  count,
  notes,
  defaultTitle,
  onClose,
  send,
}: {
  count: number;
  notes: Note[];
  defaultTitle: string;
  onClose: () => void;
  send: (target: { noteId: string } | { title: string }) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState(defaultTitle);
  const [target, setTarget] = useState('new');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = notes.filter(
    (note) =>
      !note.trashedAt &&
      displayedTitle(note.title)
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <Dialog
      open
      title="Send to note"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className={styles.picker}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          void send(target === 'new' ? { title } : { noteId: target }).catch(
            (reason: unknown) => {
              setBusy(false);
              setError(
                libraryError(
                  reason,
                  'The highlights couldn’t be sent. Try again.',
                ),
              );
            },
          );
        }}
      >
        <p>
          {count} {count === 1 ? 'highlight' : 'highlights'} with a link to the
          source page.
        </p>
        <label className={styles.radio}>
          <input
            type="radio"
            name="note-target"
            checked={target === 'new'}
            onChange={() => setTarget('new')}
          />{' '}
          Create a new note
        </label>
        {target === 'new' && (
          <Input
            label="New note title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={300}
            required
          />
        )}
        <Input
          label="Find an existing note"
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setTarget('new');
          }}
        />
        {matches.length ? (
          <fieldset className={styles.noteMatches}>
            <legend>Existing notes</legend>
            {matches.map((note) => (
              <label key={note.noteId} className={styles.radio}>
                <input
                  type="radio"
                  name="note-target"
                  checked={target === note.noteId}
                  onChange={() => setTarget(note.noteId)}
                />{' '}
                {displayedTitle(note.title)}
              </label>
            ))}
          </fieldset>
        ) : (
          <p>No existing notes match.</p>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Send {count === 1 ? 'highlight' : 'highlights'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function HighlightTools({
  save,
  close,
  floating,
  anchor,
}: {
  save: (tone: HighlightTone) => void;
  close: () => void;
  floating?: boolean;
  anchor?: PageRectangle;
}) {
  return (
    <div
      className={styles.highlightTools}
      data-floating={floating || undefined}
      style={
        floating && anchor
          ? {
              insetInlineStart: Math.min(65, anchor.x * 100) + '%',
              insetBlockStart: Math.max(3, anchor.y * 100) + '%',
            }
          : undefined
      }
      role="group"
      aria-label="Highlight selection"
    >
      {Object.entries(tones).map(([tone, label]) => (
        <Button
          key={tone}
          variant="secondary"
          onClick={() => save(tone as HighlightTone)}
        >
          <span className={styles.swatch} data-tone={tone} aria-hidden="true" />
          {label}
        </Button>
      ))}
      <Button variant="quiet" onClick={close}>
        Cancel
      </Button>
    </div>
  );
}
