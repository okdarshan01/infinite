import { useState } from 'react';
import type { CalendarItem } from '../../db/models';
import type { CalendarDraft } from '../../db/planning-repository';
import type { LocalDate } from '../../shared/lib/local-date';
import { Button, Input, Textarea } from '../../shared/ui/controls';
import { requireDay } from '../planning/planning-domain';
import {
  FormDialog,
  LinkFields,
  RelatedRecords,
  SelectField,
} from '../planning/planning-ui';
import styles from '../planning/planning.module.css';

export function CalendarForm({
  entry,
  day,
  close,
  save,
  remove,
}: {
  entry?: CalendarItem;
  day: LocalDate;
  close: () => void;
  save: (draft: CalendarDraft) => Promise<void>;
  remove: () => void;
}) {
  const [draft, setDraft] = useState({
    title: entry?.title ?? '',
    details: entry?.details ?? '',
    localDate: String(entry?.localDate ?? day),
    kind: entry?.kind ?? 'event',
    startTime: entry?.startTime ?? '09:00',
    endTime: entry?.endTime ?? '10:00',
    timed: Boolean(entry?.startTime),
    links: entry?.links ?? [],
  });
  return (
    <FormDialog
      title={entry ? 'Edit study entry' : 'New study entry'}
      submitLabel={entry ? 'Save entry' : 'Create entry'}
      close={close}
      save={() =>
        save({
          title: draft.title,
          details: draft.details,
          localDate: requireDay(draft.localDate),
          kind: draft.kind,
          startTime: draft.timed ? draft.startTime : undefined,
          endTime: draft.timed ? draft.endTime : undefined,
          links: draft.links,
        })
      }
    >
      <Input
        label="Entry title"
        value={draft.title}
        required
        maxLength={160}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <Textarea
        label="Notes"
        value={draft.details}
        rows={3}
        maxLength={2000}
        onChange={(event) =>
          setDraft({ ...draft, details: event.target.value })
        }
      />
      <div className={styles.fields}>
        <SelectField
          label="Entry type"
          value={draft.kind}
          onChange={(event) =>
            setDraft({
              ...draft,
              kind: event.target.value as CalendarItem['kind'],
            })
          }
        >
          <option value="event">Event</option>
          <option value="task">Task</option>
        </SelectField>
        <Input
          label="Date"
          type="date"
          value={draft.localDate}
          required
          onChange={(event) =>
            setDraft({ ...draft, localDate: event.target.value })
          }
        />
      </div>
      <label>
        <input
          type="checkbox"
          checked={draft.timed}
          onChange={(event) =>
            setDraft({ ...draft, timed: event.target.checked })
          }
        />{' '}
        Set a start and end time
      </label>
      {draft.timed && (
        <div className={styles.fields}>
          <Input
            label="Start time"
            type="time"
            value={draft.startTime}
            required
            onChange={(event) =>
              setDraft({ ...draft, startTime: event.target.value })
            }
          />
          <Input
            label="End time"
            type="time"
            value={draft.endTime}
            required
            onChange={(event) =>
              setDraft({ ...draft, endTime: event.target.value })
            }
          />
        </div>
      )}
      {entry?.links.length ? <RelatedRecords links={entry.links} /> : null}
      <LinkFields
        chosen={draft.links}
        change={(links) => setDraft({ ...draft, links })}
      />
      {entry && (
        <Button variant="quiet" onClick={remove}>
          Delete this entry
        </Button>
      )}
    </FormDialog>
  );
}
