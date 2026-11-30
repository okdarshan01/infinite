import { useCallback } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { planningRepository } from '../../db/planning-repository';
import { useLiveData } from '../../shared/lib/use-live-data';
import { planningMatches, readPlanningTitles } from './planning-titles';

export default function PlanningSearch({ query }: { query: string }) {
  const {
    workspace: { workspaceId },
  } = useSettings();
  const read = useCallback(
    () => readPlanningTitles(planningRepository, workspaceId),
    [workspaceId],
  );
  const result = useLiveData(read);
  if (!query.trim()) return null;
  if (!result) return <p role="status">Searching goals and habits…</p>;
  if (!result.data)
    return <p role="alert">Goals and habits couldn’t be searched.</p>;
  const matches = planningMatches(result.data, query);
  return (
    <>
      {(['Goals', 'Habits', 'Sheets'] as const).map((group) => {
        const entries = matches.filter((item) => item.group === group);
        if (group === 'Sheets' && !entries.length) return null;
        return (
          <section key={group} aria-label={group + ' search results'}>
            <h3>{group}</h3>
            {entries.length ? (
              <ul>
                {entries.map((entry) => (
                  <li key={entry.path}>
                    <Link to={entry.path}>{entry.label}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No matching {group.toLocaleLowerCase()}.</p>
            )}
          </section>
        );
      })}
    </>
  );
}
