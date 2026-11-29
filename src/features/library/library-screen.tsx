import { useCallback, useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useSettings } from '../../app/settings-context';
import type { LibraryItem, NoteTag, ReadingStatus } from '../../db/models';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icons';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import {
  filterLibrary,
  libraryError,
  pdfPagePath,
  statuses,
} from './library-domain';
import type { LibraryFilters, LibrarySort } from './library-domain';
import { LibraryImport } from './library-import';
import { libraryRepository } from './library-repository';
import { useLiveData } from '../../shared/lib/use-live-data';
import { useObjectUrl } from './use-object-url';
import styles from './library.module.css';

type ItemAction = { type: 'edit' | 'delete'; item: LibraryItem };

function Select({
  label,
  children,
  ...props
}: React.ComponentProps<'select'> & { label: string }) {
  const fallback = useId();
  const id = props.id ?? fallback;
  return (
    <div className={styles.select}>
      <label htmlFor={id}>{label}</label>
      <select {...props} id={id}>
        {children}
      </select>
    </div>
  );
}

function Cover({ item }: { item: LibraryItem }) {
  const url = useObjectUrl(item.coverThumbnail);
  return (
    <div className={styles.cover} aria-hidden="true">
      {url ? (
        <img src={url} alt="" loading="lazy" />
      ) : (
        <Icon name="library" size={42} />
      )}
    </div>
  );
}

export function LibraryCatalog({
  items,
  tags,
  view,
  onView,
  onAction,
}: {
  items: LibraryItem[];
  tags: NoteTag[];
  view: 'grid' | 'list';
  onView: (view: 'grid' | 'list') => void;
  onAction: (action: ItemAction) => void;
}) {
  const [filters, setFilters] = useState<LibraryFilters>({});
  const visible = filterLibrary(items, filters);
  return (
    <>
      <div className={styles.filters}>
        <Input
          type="search"
          label="Find a PDF"
          placeholder="Title or author"
          value={filters.query ?? ''}
          onChange={(event) =>
            setFilters({ ...filters, query: event.target.value })
          }
        />
        <Select
          label="Status"
          value={filters.status ?? ''}
          onChange={(event) =>
            setFilters({
              ...filters,
              status: (event.target.value || undefined) as
                ReadingStatus | undefined,
            })
          }
        >
          <option value="">All statuses</option>
          {Object.entries(statuses).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          label="Tag"
          value={filters.tag ?? ''}
          onChange={(event) =>
            setFilters({ ...filters, tag: event.target.value || undefined })
          }
        >
          <option value="">All tags</option>
          {tags.map((tag) => (
            <option key={tag.tagId} value={tag.tagId}>
              {tag.name}
            </option>
          ))}
        </Select>
        <Select
          label="Sort by"
          value={filters.sort ?? 'recent'}
          onChange={(event) =>
            setFilters({ ...filters, sort: event.target.value as LibrarySort })
          }
        >
          <option value="recent">Recently opened</option>
          <option value="added">Recently added</option>
          <option value="title">Title</option>
          <option value="progress">Reading progress</option>
        </Select>
        <div className={styles.actions} role="group" aria-label="Library view">
          <Button
            variant="secondary"
            aria-pressed={view === 'grid'}
            onClick={() => onView('grid')}
          >
            Grid
          </Button>
          <Button
            variant="secondary"
            aria-pressed={view === 'list'}
            onClick={() => onView('list')}
          >
            List
          </Button>
        </div>
      </div>
      {visible.length > 0 ? (
        <ul
          className={styles.catalog}
          data-view={view}
          aria-label="Library PDFs"
        >
          {visible.map((item) => (
            <li key={item.itemId}>
              <Cover item={item} />
              <div className={styles.book}>
                <h3>
                  <Link to={pdfPagePath(item.itemId)}>{item.title}</Link>
                </h3>
                {item.author && <p>{item.author}</p>}
                <p>
                  {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                  {statuses[item.status]}
                </p>
                <progress
                  value={item.progress}
                  max={100}
                  aria-label={'Reading progress for ' + item.title}
                />
                <div className={styles.actions}>
                  <Button
                    variant="quiet"
                    aria-label={'Edit ' + item.title}
                    onClick={() => onAction({ type: 'edit', item })}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="quiet"
                    aria-label={'Delete ' + item.title}
                    onClick={() => onAction({ type: 'delete', item })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No PDFs match"
          description="Try another title, author, status, or tag."
          action={
            <Button variant="secondary" onClick={() => setFilters({})}>
              Clear filters
            </Button>
          }
        />
      )}
    </>
  );
}

export function ItemDialog({
  action,
  tags,
  close,
  save,
  remove,
}: {
  action: ItemAction;
  tags: NoteTag[];
  close: () => void;
  save: (
    item: Pick<LibraryItem, 'title' | 'author' | 'status' | 'tagIds'>,
    newTag: string,
  ) => Promise<void>;
  remove: () => Promise<void>;
}) {
  const { item } = action;
  const [draft, setDraft] = useState({
    title: item.title,
    author: item.author ?? '',
    status: item.status,
    tagIds: item.tagIds,
  });
  const [newTag, setNewTag] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const deleting = action.type === 'delete';
  return (
    <Dialog
      title={deleting ? 'Delete PDF?' : 'Edit PDF details'}
      open
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          void (deleting ? remove() : save(draft, newTag)).then(
            close,
            (reason: unknown) => {
              setBusy(false);
              setError(
                libraryError(
                  reason,
                  'This change couldn’t be saved. Try again.',
                ),
              );
            },
          );
        }}
      >
        {deleting ? (
          <p>
            “{item.title}” and its highlights will be removed from this browser.
            Quotes and source labels you sent to notes will stay in those notes.
          </p>
        ) : (
          <>
            <Input
              label="Title"
              value={draft.title}
              required
              maxLength={300}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
            />
            <Input
              label="Author"
              value={draft.author}
              maxLength={200}
              onChange={(event) =>
                setDraft({ ...draft, author: event.target.value })
              }
            />
            <Select
              label="Reading status"
              value={draft.status}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  status: event.target.value as ReadingStatus,
                })
              }
            >
              {Object.entries(statuses).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
            {tags.length > 0 && (
              <fieldset className={styles.tagOptions}>
                <legend>Tags</legend>
                {tags.map((tag) => (
                  <label key={tag.tagId}>
                    <input
                      type="checkbox"
                      checked={draft.tagIds.includes(tag.tagId)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          tagIds: event.target.checked
                            ? [...draft.tagIds, tag.tagId]
                            : draft.tagIds.filter((id) => id !== tag.tagId),
                        })
                      }
                    />{' '}
                    {tag.name}
                  </label>
                ))}
              </fieldset>
            )}
            <Input
              label="Add a tag"
              value={newTag}
              maxLength={60}
              onChange={(event) => setNewTag(event.target.value)}
            />
          </>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant={deleting ? 'danger' : 'primary'}
            type="submit"
            loading={busy}
          >
            {deleting ? 'Delete PDF' : 'Save details'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function LibraryScreen() {
  const {
    workspace: { workspaceId },
    device,
  } = useSettings();
  const location = useLocation();
  const toast = useToast();
  const [action, setAction] = useState<ItemAction>();
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(async () => {
    const [items, tags] = await Promise.all([
      libraryRepository.list(workspaceId),
      libraryRepository.tags(workspaceId),
    ]);
    return { items, tags, attempt };
  }, [workspaceId, attempt]);
  const result = useLiveData(read);
  const continuing = result?.data?.items.find(
    (item) => item.status === 'reading',
  );

  return (
    <div className={styles.workspace}>
      <LibraryImport workspaceId={workspaceId} requestKey={location.key} />
      {device.libraryPersistence && (
        <p className={styles.storageNote}>
          {device.libraryPersistence === 'granted'
            ? 'This browser granted extra protection for your local PDFs. Clearing site data still removes them.'
            : 'Your PDFs are saved here on this device. Keep the originals in case this browser clears its storage.'}
        </p>
      )}
      {continuing && (
        <Card className={styles.resume}>
          <div>
            <h2>Continue reading</h2>
            <p>
              {continuing.title} · Page {continuing.lastPage} of{' '}
              {continuing.pageCount}
            </p>
          </div>
          <Link to={pdfPagePath(continuing.itemId)}>Resume reading</Link>
        </Card>
      )}
      {!result && <Skeleton label="Opening Library" />}
      {result?.failed && (
        <EmptyState
          title="Your Library couldn’t open"
          description="Check that this browser can save site data and try again."
          action={
            <Button onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </Button>
          }
        />
      )}
      {result?.data &&
        (result.data.items.length > 0 ? (
          <LibraryCatalog
            items={result.data.items}
            tags={result.data.tags}
            view={device.libraryView ?? 'grid'}
            onView={(libraryView) =>
              void libraryRepository.setDevice({ libraryView }).catch(() =>
                toast({
                  kind: 'error',
                  message: 'Your Library view couldn’t be saved.',
                }),
              )
            }
            onAction={setAction}
          />
        ) : (
          <Card>
            <EmptyState
              title="A place for your reading"
              description="Add a PDF above to read, mark a passage, and bring it into a note."
              icon={<Icon name="library" size={25} />}
            />
          </Card>
        ))}
      {action && (
        <ItemDialog
          key={action.item.itemId + action.type}
          action={action}
          tags={result?.data?.tags ?? []}
          close={() => setAction(undefined)}
          save={(draft, newTag) =>
            libraryRepository.updateMetadata(
              workspaceId,
              action.item.itemId,
              draft,
              newTag,
            )
          }
          remove={async () => {
            await libraryRepository.delete(workspaceId, action.item.itemId);
            toast({
              kind: 'success',
              message: 'PDF and its highlights removed.',
            });
          }}
        />
      )}
    </div>
  );
}
