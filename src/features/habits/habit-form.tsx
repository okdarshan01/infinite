import { useState } from 'react';
import type { Goal, Habit, HabitSchedule } from '../../db/models';
import type { HabitDraft } from '../../db/planning-repository';
import type { LocalDate } from '../../shared/lib/local-date';
import { Input, Textarea } from '../../shared/ui/controls';
import { requireDay } from '../planning/planning-domain';
import { FormDialog, LinkFields, SelectField } from '../planning/planning-ui';
import styles from '../planning/planning.module.css';

const weekdays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function HabitForm({
  habit,
  goals,
  today,
  close,
  save,
}: {
  habit?: Habit;
  goals: Goal[];
  today: LocalDate;
  close: () => void;
  save: (draft: HabitDraft) => Promise<void | boolean>;
}) {
  const savedRule = habit?.schedules.at(-1)?.rule;
  const [draft, setDraft] = useState({
    title: habit?.title ?? '',
    description: habit?.description ?? '',
    startOn: String(habit?.startOn ?? today),
    endOn: String(habit?.endOn ?? ''),
    goalId: habit?.goalId ?? '',
    links: habit?.links ?? [],
    kind: savedRule?.kind ?? 'daily',
    days: savedRule?.kind === 'weekdays' ? savedRule.days : [1, 2, 3, 4, 5],
    target: String(savedRule?.kind === 'weekly' ? savedRule.target : 3),
  });
  return (
    <FormDialog
      title={habit ? 'Edit habit' : 'New habit'}
      submitLabel={habit ? 'Save habit' : 'Create habit'}
      close={close}
      save={() => {
        const { kind, target, days, goalId, ...fields } = draft;
        const rule: HabitSchedule =
          kind === 'weekly'
            ? { kind, target: Number(target) }
            : kind === 'weekdays'
              ? { kind, days }
              : { kind };
        return save({
          ...fields,
          rule,
          goalId: goalId || undefined,
          startOn: requireDay(fields.startOn),
          endOn: fields.endOn ? requireDay(fields.endOn) : undefined,
        });
      }}
    >
      <Input
        label="Habit title"
        value={draft.title}
        maxLength={160}
        required
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <Textarea
        label="Description"
        rows={2}
        value={draft.description}
        maxLength={1000}
        onChange={(event) =>
          setDraft({ ...draft, description: event.target.value })
        }
      />
      <div className={styles.fields}>
        <Input
          label="Start date"
          type="date"
          value={draft.startOn}
          readOnly={Boolean(habit)}
          required
          hint={
            habit
              ? 'The original start date stays with your history.'
              : undefined
          }
          onChange={(event) =>
            setDraft({ ...draft, startOn: event.target.value })
          }
        />
        <Input
          label="End date"
          type="date"
          value={draft.endOn}
          onChange={(event) =>
            setDraft({ ...draft, endOn: event.target.value })
          }
        />
      </div>
      <SelectField
        label="Schedule"
        value={draft.kind}
        onChange={(event) =>
          setDraft({
            ...draft,
            kind: event.target.value as HabitSchedule['kind'],
          })
        }
      >
        <option value="daily">Every day</option>
        <option value="weekdays">Specific weekdays</option>
        <option value="weekly">Times per week</option>
      </SelectField>
      {draft.kind === 'weekdays' && (
        <fieldset className={styles.checklist}>
          <legend>Days of the week</legend>
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={draft.days.includes(day)}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    days: event.target.checked
                      ? [...draft.days, day]
                      : draft.days.filter((value) => value !== day),
                  })
                }
              />
              {weekdays[day]}
            </label>
          ))}
        </fieldset>
      )}
      {draft.kind === 'weekly' && (
        <Input
          label="Times per week"
          type="number"
          min={1}
          max={7}
          required
          value={draft.target}
          onChange={(event) =>
            setDraft({ ...draft, target: event.target.value })
          }
        />
      )}
      {habit && (
        <p className={styles.meta}>
          Schedule changes apply from tomorrow. Changes to or from a weekly
          target start next Monday.
        </p>
      )}
      {goals.length > 0 && (
        <SelectField
          label="Linked goal"
          value={draft.goalId}
          onChange={(event) =>
            setDraft({ ...draft, goalId: event.target.value })
          }
        >
          <option value="">No linked goal</option>
          {goals.map((goal) => (
            <option key={goal.goalId} value={goal.goalId}>
              {goal.title}
            </option>
          ))}
        </SelectField>
      )}
      <LinkFields
        chosen={draft.links}
        change={(links) => setDraft({ ...draft, links })}
      />
    </FormDialog>
  );
}
