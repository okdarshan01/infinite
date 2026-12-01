import { planningRepository } from '../../db/planning-repository';
import type { Habit, HabitLog } from '../../db/models';
import type { LocalDate } from '../../shared/lib/local-date';
import { Button } from '../../shared/ui/controls';
import { useToast } from '../../shared/ui/toast';
import { usePlanningAction } from '../planning/planning-ui';
import styles from '../planning/planning.module.css';

export function HabitCheckIn({
  workspaceId,
  habit,
  day,
  current,
}: {
  workspaceId: string;
  habit: Habit;
  day: LocalDate;
  current?: HabitLog;
}) {
  const { busy, run } = usePlanningAction();
  const toast = useToast();
  async function check(state?: HabitLog['state']) {
    await run(async () => {
      const { saved, previous } = await planningRepository.logHabit(
        workspaceId,
        habit.habitId,
        day,
        state,
        current?.note,
        current ?? null,
      );
      toast({
        message:
          state === 'completed'
            ? 'Check-in saved. A small step counts.'
            : state === 'skipped'
              ? 'Day marked as skipped.'
              : 'Check-in cleared.',
        action: {
          label: 'Undo',
          run: () => {
            void run(
              () =>
                planningRepository.logHabit(
                  workspaceId,
                  habit.habitId,
                  day,
                  previous?.state,
                  previous?.note,
                  saved ?? null,
                ),
              'Check-in restored.',
            );
          },
        },
      });
    });
  }
  return (
    <div
      className={styles.actions}
      role="group"
      aria-label={'Check in for ' + habit.title}
    >
      <Button
        variant={current?.state === 'completed' ? 'secondary' : 'primary'}
        aria-pressed={current?.state === 'completed'}
        disabled={busy}
        onClick={() => void check('completed')}
      >
        Complete
      </Button>
      <Button
        variant="quiet"
        aria-pressed={current?.state === 'skipped'}
        disabled={busy}
        onClick={() => void check('skipped')}
      >
        Skip
      </Button>
      {current && (
        <Button variant="quiet" disabled={busy} onClick={() => void check()}>
          Clear check-in
        </Button>
      )}
      <span
        className={styles.badge}
        data-kind={current?.state === 'completed' ? 'success' : undefined}
      >
        {current?.state === 'completed'
          ? 'Completed'
          : current?.state === 'skipped'
            ? 'Skipped'
            : 'Open today'}
      </span>
    </div>
  );
}
