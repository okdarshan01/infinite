import { useState } from 'react';
import type { Habit, HabitLog } from '../../db/models';
import { planningRepository } from '../../db/planning-repository';
import type { LocalDate } from '../../shared/lib/local-date';
import { Input, Textarea } from '../../shared/ui/controls';
import { requireDay } from '../planning/planning-domain';
import { FormDialog, SelectField } from '../planning/planning-ui';

export function CheckInDialog({
  day,
  habit,
  logs,
  today,
  workspaceId,
  close,
  fixedDate = false,
  onSaved,
}: {
  day: LocalDate;
  habit: Habit;
  logs: HabitLog[];
  today: LocalDate;
  workspaceId: string;
  close: () => void;
  fixedDate?: boolean;
  onSaved?: (
    date: LocalDate,
    result: Awaited<ReturnType<typeof planningRepository.logHabit>>,
  ) => void;
}) {
  const [date, setDate] = useState<string>(day);
  const existing = logs.find(({ localDate }) => localDate === date);
  const [edit, setEdit] = useState<{
    day: string;
    state: HabitLog['state'] | 'clear';
    note: string;
  }>();
  const draft =
    edit?.day === date
      ? edit
      : {
          day: date,
          state: existing?.state ?? 'completed',
          note: existing?.note ?? '',
        };
  return (
    <FormDialog
      title="Log a check-in"
      submitLabel="Save check-in"
      close={close}
      save={async () => {
        const day = requireDay(date);
        const result = await planningRepository.logHabit(
          workspaceId,
          habit.habitId,
          day,
          draft.state === 'clear' ? undefined : draft.state,
          draft.note,
          existing ?? null,
        );
        onSaved?.(day, result);
      }}
    >
      <Input
        label="Check-in date"
        type="date"
        min={habit.startOn}
        readOnly={fixedDate}
        max={today}
        value={date}
        required
        onChange={(event) => setDate(event.target.value)}
      />
      <SelectField
        label="Check-in"
        value={draft.state}
        onChange={(event) =>
          setEdit({ ...draft, state: event.target.value as typeof draft.state })
        }
      >
        <option value="completed">Completed</option>
        <option value="skipped">Skipped</option>
        {existing && <option value="clear">Clear check-in</option>}
      </SelectField>
      <Textarea
        label="Check-in note"
        rows={2}
        maxLength={1000}
        value={draft.note}
        onChange={(event) => setEdit({ ...draft, note: event.target.value })}
      />
    </FormDialog>
  );
}
