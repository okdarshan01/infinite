import { useCallback } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { pdfPagePath } from './library-domain';
import { libraryRepository } from './library-repository';
import { useLiveData } from '../../shared/lib/use-live-data';

export default function LibrarySearch({ query }: { query: string }) {
  const {
    workspace: { workspaceId },
  } = useSettings();
  const read = useCallback(
    () => libraryRepository.list(workspaceId),
    [workspaceId],
  );
  const result = useLiveData(read);
  if (!query.trim()) return null;
  const term = query.trim().toLocaleLowerCase();
  const matches =
    result?.data?.filter((item) =>
      item.title.toLocaleLowerCase().includes(term),
    ) ?? [];
  return (
    <section aria-label="Library search results">
      <h3>Library</h3>
      {result?.failed ? (
        <p role="alert">Library titles couldn’t be searched.</p>
      ) : !result ? (
        <p>Searching Library…</p>
      ) : matches.length === 0 ? (
        <p>No matching PDFs.</p>
      ) : (
        <ul>
          {matches.map((item) => (
            <li key={item.itemId}>
              <Link to={pdfPagePath(item.itemId)}>{item.title}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
