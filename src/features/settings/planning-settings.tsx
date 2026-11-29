import { useState } from 'react';
import { useSettings } from '../../app/settings-context';
import { planningRepository } from '../../db/planning-repository';
import type { WeekStart } from '../../shared/lib/local-date';
import { Button } from '../../shared/ui/controls';
import { Card } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import {
  FormDialog,
  SelectField,
  usePlanningAction,
} from '../planning/planning-ui';
import styles from '../planning/planning.module.css';

export function PlanningSettings() {
  const {
    workspace: { workspaceId },
    device,
  } = useSettings();
  const { busy, run } = usePlanningAction();
  const toast = useToast();
  const [reset, setReset] = useState(false);
  return (
    <>
      <Card className={styles.section}>
        <h2>Calendar</h2>
        <SelectField
          label="Calendar week starts on"
          value={device.calendarWeekStart ?? 1}
          disabled={busy}
          onChange={(event) => {
            const value = Number(event.target.value) as WeekStart;
            void run(
              () => planningRepository.setWeekStart(value),
              'Calendar preference saved.',
            );
          }}
        >
          <option value={1}>Monday</option>
          <option value={0}>Sunday</option>
        </SelectField>
        <p className={styles.meta}>
          Weekly habit targets use Monday-start weeks. This setting changes the
          Calendar display.
        </p>
      </Card>
      <Card className={styles.section}>
        <h2>Planning data</h2>
        <p>
          Remove all goals, milestones, habits, and check-ins from this
          workspace.
        </p>
        <div>
          <Button variant="danger" onClick={() => setReset(true)}>
            Reset goals and habit data
          </Button>
        </div>
      </Card>
      {reset && (
        <FormDialog
          title="Reset goals and habit data?"
          submitLabel="Reset planning data"
          confirmation="RESET"
          danger
          close={() => setReset(false)}
          save={async () => {
            await planningRepository.resetGoalsAndHabits(workspaceId);
            toast({
              kind: 'success',
              message: 'Goals and habit data were reset.',
            });
          }}
        >
          <p>
            This permanently deletes goals, milestones, habits, and check-ins.
            Notes, PDFs, and calendar entries will stay.
          </p>
        </FormDialog>
      )}
    </>
  );
}
