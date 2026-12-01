import { sheetSummary } from './sheet-summary';
import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import type { Spreadsheet } from '../../db/models';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icons';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { SheetError } from './sheet-domain';
import type { SheetDocument } from './sheet-domain';
import { sheetRepository } from './sheet-repository';
import { fromTemplate, templates } from './sheet-templates';
import { ImportSheet } from './sheet-transfer';
import styles from './sheets.module.css';

type Shelf = 'active' | 'archive' | 'trash';
type Sort = 'updated' | 'created' | 'title';
type Action = { type: 'rename' | 'delete' | 'trash'; sheet: Spreadsheet };

export function SheetListContent({
  sheets,
  openCreate,
  openImport,
  change,
}: {
  sheets: Spreadsheet[];
  openCreate: () => void;
  openImport: () => void;
  change: (
    sheet: Spreadsheet,
    action: 'rename' | 'archive' | 'restore' | 'duplicate' | 'trash' | 'delete',
  ) => void;
}) {
  const [shelf, setShelf] = useState<Shelf>('active');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [sort, setSort] = useState<Sort>('updated');
  const [query, setQuery] = useState('');
  const summary = useMemo(() => sheetSummary(sheets), [sheets]);
  const visible = sheets
    .filter((sheet) => {
      const matches = sheet.title
        .toLowerCase()
        .includes(query.trim().toLowerCase());
      const location = sheet.trashedAt
        ? 'trash'
        : sheet.archived
          ? 'archive'
          : 'active';
      return matches && location === shelf;
    })
    .sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : sort === 'created'
          ? b.createdAt.localeCompare(a.createdAt)
          : b.updatedAt.localeCompare(a.updatedAt),
    );

  return (
    <>
      <header className={styles.heading}>
        <div>
          <h2>Your spreadsheets</h2>
          <p className={styles.hint}>
            {summary.count} active {summary.count === 1 ? 'sheet' : 'sheets'}
          </p>
        </div>
        <div className={styles.actions}>
          <Button onClick={openCreate}>New sheet</Button>
          <Button variant="secondary" onClick={openImport}>
            Import CSV
          </Button>
        </div>
      </header>
      <div className={styles.controls}>
        <Input
          label="Search sheet titles"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <label>
          Location
          <select
            value={shelf}
            onChange={(event) => setShelf(event.target.value as Shelf)}
          >
            <option value="active">Active</option>
            <option value="archive">Archive</option>
            <option value="trash">Trash</option>
          </select>
        </label>
        <label>
          Sort sheets
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
          >
            <option value="updated">Recently updated</option>
            <option value="created">Recently created</option>
            <option value="title">Title</option>
          </select>
        </label>
        <label>
          Display
          <select
            value={view}
            onChange={(event) => setView(event.target.value as typeof view)}
          >
            <option value="grid">Grid</option>
            <option value="list">List</option>
          </select>
        </label>
      </div>
      {visible.length ? (
        <div className={styles.list} data-view={view}>
          {visible.map((sheet) => (
            <Card key={sheet.sheetId}>
              <h3>
                {sheet.trashedAt ? (
                  sheet.title
                ) : (
                  <Link to={'/sheets/' + sheet.sheetId}>{sheet.title}</Link>
                )}
              </h3>
              {sheet.description && <p>{sheet.description}</p>}
              <p className={styles.hint}>
                {sheet.rowCount} rows · {sheet.columns.length} columns
              </p>
              <div className={styles.actions}>
                {sheet.trashedAt ? (
                  <>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'restore')}
                      aria-label={'Restore ' + sheet.title}
                    >
                      Restore
                    </Button>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'delete')}
                      aria-label={'Delete ' + sheet.title}
                    >
                      Delete permanently
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'rename')}
                      aria-label={'Rename ' + sheet.title}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'duplicate')}
                      aria-label={'Duplicate ' + sheet.title}
                    >
                      Duplicate
                    </Button>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'archive')}
                      aria-label={
                        (sheet.archived ? 'Unarchive ' : 'Archive ') +
                        sheet.title
                      }
                    >
                      {sheet.archived ? 'Unarchive' : 'Archive'}
                    </Button>
                    <Button
                      variant="quiet"
                      onClick={() => change(sheet, 'trash')}
                      aria-label={'Trash ' + sheet.title}
                    >
                      Move to Trash
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Icon name="sheets" />}
            title={
              query
                ? 'No matching sheets'
                : shelf === 'active'
                  ? 'Make room for your ideas'
                  : shelf === 'archive'
                    ? 'Your archive is empty'
                    : 'Your trash is empty'
            }
            description={
              query
                ? 'Try a different word or look in another location.'
                : shelf === 'active'
                  ? 'Start with a blank sheet or a small template you can make your own.'
                  : 'Sheets you move here will appear in this view.'
            }
            action={
              query ? (
                <Button variant="secondary" onClick={() => setQuery('')}>
                  Clear search
                </Button>
              ) : shelf === 'active' ? (
                <Button variant="secondary" onClick={openCreate}>
                  Choose a template
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}
    </>
  );
}

export function TemplateChoices({
  choose,
  busy,
}: {
  choose: (title: string, template?: (typeof templates)[number]) => void;
  busy: boolean;
}) {
  return (
    <div className={styles.form}>
      <p>
        Start with an empty grid or a template filled with editable sample data.
      </p>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => choose('Untitled sheet')}
      >
        Blank sheet
      </Button>
      {templates.map((template) => (
        <Button
          key={template.title}
          variant="secondary"
          disabled={busy}
          onClick={() => choose(template.title, template)}
        >
          {template.title}
        </Button>
      ))}
    </div>
  );
}

export default function SheetsList() {
  const { workspace } = useSettings();
  const workspaceId = workspace.workspaceId;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [create, setCreate] = useState(false);
  const [importing, setImporting] = useState(false);
  const [action, setAction] = useState<Action>();
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(() => {
    if (attempt >= 0) return sheetRepository.list(workspaceId);
    return Promise.resolve([]);
  }, [workspaceId, attempt]);
  const result = useLiveData(read);
  const creating = create || params.get('new') === 'sheet';
  function closeCreate() {
    setCreate(false);
    setError('');
    if (params.has('new'))
      setParams(
        (current) => {
          current.delete('new');
          return current;
        },
        { replace: true },
      );
  }
  async function save(name: string, document?: SheetDocument) {
    const sheet = await sheetRepository.create(workspaceId, name, document);
    void navigate('/sheets/' + sheet.sheetId);
  }
  async function run(operation: () => Promise<unknown>, success?: () => void) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await operation();
      success?.();
    } catch (reason) {
      setError(
        reason instanceof SheetError
          ? reason.message
          : 'This change couldn’t be saved. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Manage sheets" className={styles.page}>
      {!result ? (
        <Skeleton label="Opening spreadsheets" />
      ) : result.failed ? (
        <Card>
          <EmptyState
            title="Sheets couldn’t be opened"
            description="Try opening the spreadsheet catalog again."
            action={
              <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
            }
          />
        </Card>
      ) : (
        <SheetListContent
          sheets={result.data ?? []}
          openCreate={() => setCreate(true)}
          openImport={() => setImporting(true)}
          change={(sheet, type) => {
            if (type === 'duplicate')
              void run(async () => {
                const next = await sheetRepository.duplicate(
                  workspaceId,
                  sheet.sheetId,
                );
                void navigate('/sheets/' + next.sheetId);
              });
            else if (type === 'archive')
              void run(() =>
                sheetRepository.setState(workspaceId, sheet.sheetId, {
                  archived: !sheet.archived,
                }),
              );
            else if (type === 'restore')
              void run(() =>
                sheetRepository.restore(workspaceId, sheet.sheetId),
              );
            else {
              setError('');
              setAction({ type, sheet });
              setTitle(sheet.title);
            }
          }}
        />
      )}
      {!creating && !action && error && <p role="alert">{error}</p>}
      <Dialog
        open={creating}
        title="New sheet"
        dismissible={!busy}
        onClose={closeCreate}
      >
        {error && <p role="alert">{error}</p>}
        <TemplateChoices
          busy={busy}
          choose={(name, template) =>
            void run(() =>
              save(name, template && fromTemplate(workspaceId, template)),
            )
          }
        />
      </Dialog>
      {importing && (
        <ImportSheet
          workspaceId={workspaceId}
          close={() => setImporting(false)}
          save={save}
        />
      )}
      {action && (
        <Dialog
          open
          title={
            action.type === 'rename'
              ? 'Rename sheet'
              : action.type === 'trash'
                ? 'Move sheet to Trash'
                : 'Permanently delete sheet'
          }
          onClose={() => setAction(undefined)}
          dismissible={!busy}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              const { sheet, type } = action;
              void run(
                () => {
                  if (type === 'rename')
                    return sheetRepository.rename(
                      workspaceId,
                      sheet.sheetId,
                      title,
                    );
                  if (type === 'trash')
                    return sheetRepository.trash(workspaceId, sheet.sheetId);
                  return sheetRepository.deletePermanently(
                    workspaceId,
                    sheet.sheetId,
                  );
                },
                () => setAction(undefined),
              );
            }}
          >
            {action.type === 'rename' ? (
              <Input
                label="Sheet title"
                maxLength={120}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            ) : (
              <p>
                {action.type === 'trash'
                  ? 'You can restore ' +
                    action.sheet.title +
                    ' from Trash later.'
                  : 'Delete ' +
                    action.sheet.title +
                    ' and all its cells? This can’t be undone.'}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className={styles.actions}>
              <Button type="submit" loading={busy}>
                {action.type === 'rename'
                  ? 'Save title'
                  : action.type === 'trash'
                    ? 'Move to Trash'
                    : 'Delete permanently'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => setAction(undefined)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
