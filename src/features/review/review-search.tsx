import { useCallback } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { useLiveData } from '../../shared/lib/use-live-data';
import { reviewPath, weekLabel } from './review-domain';
import { reviewRepository } from './review-repository';

export default function ReviewSearch({ query }: { query: string }) {
  const { workspace } = useSettings();
  const read = useCallback(
    () => reviewRepository.searchRecords(workspace.workspaceId),
    [workspace.workspaceId],
  );
  const result = useLiveData(read);
  const term = query.trim().toLocaleLowerCase();
  if (!term) return null;
  if (!result) return <p role="status">Searching weekly reviews…</p>;
  if (!result.data)
    return <p role="alert">Weekly reviews couldn’t be searched.</p>;
  const matches = result.data
    .filter(
      ({ weekStart, focusGoals }) =>
        weekStart.includes(term) ||
        weekLabel(weekStart).toLocaleLowerCase().includes(term) ||
        focusGoals.some(({ title }) =>
          title.toLocaleLowerCase().includes(term),
        ),
    )
    .slice(0, 20);
  if (!matches.length) return null;
  return (
    <section aria-label="Weekly Review search results">
      <h3>Weekly Reviews</h3>
      <ul>
        {matches.map(({ weekStart }) => (
          <li key={weekStart}>
            <Link to={reviewPath(weekStart)}>{weekLabel(weekStart)}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
