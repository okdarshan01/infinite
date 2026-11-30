import { useState } from 'react';
import type { Goal, GoalHorizon } from '../../db/models';
import type { GoalDraft } from '../../db/planning-repository';
import type { LocalDate } from '../../shared/lib/local-date';
import { Input, Textarea } from '../../shared/ui/controls';
import { requireDay } from '../planning/planning-domain';
import { FormDialog, LinkFields, SelectField } from '../planning/planning-ui';
import styles from '../planning/planning.module.css';

export const horizons: Record<GoalHorizon, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
  quarter: 'Quarter',
  year: 'Year',
};

export function GoalForm({
  goal,
  prefill,
  parents,
  today,
  close,
  save,
}: {
  goal?: Goal;
  prefill?: Pick<GoalDraft, 'title' | 'description'>;
  parents: Goal[];
  today: LocalDate;
  close: () => void;
  save: (draft: GoalDraft) => Promise<void | boolean>;
}) {
  const [draft, setDraft] = useState({
    title: goal?.title ?? prefill?.title ?? '',
    description: goal?.description ?? prefill?.description ?? '',
    dueDate: String(goal?.dueDate ?? today),
    startOn: String(goal?.startOn ?? ''),
    area: goal?.area ?? '',
    horizon: goal?.horizon ?? 'week',
    parentGoalId: goal?.parentGoalId ?? '',
    progressMode: goal?.progressMode ?? 'milestones',
    manualProgress: String(goal?.manualProgress ?? 0),
    links: goal?.links ?? [],
  });
  return (
    <FormDialog
      title={goal ? 'Edit goal' : 'New goal'}
      submitLabel={goal ? 'Save goal' : 'Create goal'}
      close={close}
      save={() =>
        save({
          ...draft,
          dueDate: requireDay(draft.dueDate),
          startOn: draft.startOn ? requireDay(draft.startOn) : undefined,
          parentGoalId: draft.parentGoalId || undefined,
          manualProgress: Number(draft.manualProgress),
        })
      }
    >
      <Input
        label="Goal title"
        value={draft.title}
        required
        maxLength={160}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <Textarea
        label="Description"
        value={draft.description}
        maxLength={4000}
        rows={3}
        onChange={(event) =>
          setDraft({ ...draft, description: event.target.value })
        }
      />
      <div className={styles.fields}>
        <Input
          label="Start date"
          type="date"
          value={draft.startOn}
          onChange={(event) =>
            setDraft({ ...draft, startOn: event.target.value })
          }
        />
        <Input
          label="Target date"
          type="date"
          value={draft.dueDate}
          required
          onChange={(event) =>
            setDraft({ ...draft, dueDate: event.target.value })
          }
        />
      </div>
      <div className={styles.fields}>
        <SelectField
          label="Horizon"
          value={draft.horizon}
          onChange={(event) =>
            setDraft({ ...draft, horizon: event.target.value as GoalHorizon })
          }
        >
          {Object.entries(horizons).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </SelectField>
        <Input
          label="Area"
          placeholder="Optional"
          value={draft.area}
          maxLength={60}
          onChange={(event) => setDraft({ ...draft, area: event.target.value })}
        />
      </div>
      {parents.length > 0 && (
        <SelectField
          label="Parent goal"
          value={draft.parentGoalId}
          onChange={(event) =>
            setDraft({ ...draft, parentGoalId: event.target.value })
          }
        >
          <option value="">No parent goal</option>
          {parents.map((parent) => (
            <option key={parent.goalId} value={parent.goalId}>
              {parent.title}
            </option>
          ))}
        </SelectField>
      )}
      <SelectField
        label="Progress"
        value={draft.progressMode}
        onChange={(event) =>
          setDraft({
            ...draft,
            progressMode: event.target.value as NonNullable<
              Goal['progressMode']
            >,
          })
        }
      >
        <option value="milestones">From milestones</option>
        <option value="manual">Set manually</option>
      </SelectField>
      {draft.progressMode === 'manual' && (
        <Input
          label="Progress percent"
          type="number"
          min={0}
          max={100}
          required
          value={draft.manualProgress}
          onChange={(event) =>
            setDraft({ ...draft, manualProgress: event.target.value })
          }
        />
      )}
      <LinkFields
        chosen={draft.links}
        change={(links) => setDraft({ ...draft, links })}
      />
    </FormDialog>
  );
}
