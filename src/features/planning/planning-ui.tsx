import { useCallback, useId, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { planningRepository } from '../../db/planning-repository';
import type { RecordLink } from '../../db/models';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Card, EmptyState, Skeleton } from '../../shared/ui/surfaces';
import { useToast } from '../../shared/ui/toast';
import { PlanningError } from './planning-domain';
import styles from './planning.module.css';

export function planningMessage(reason: unknown, fallback: string) {
  if (reason instanceof PlanningError) return reason.message;
  if (
    reason &&
    typeof reason === 'object' &&
    'name' in reason &&
    reason.name === 'QuotaExceededError'
  )
    return 'This browser is low on storage. Free some space, then try again.';
  return fallback;
}

export function SelectField({
  label,
  children,
  ...props
}: ComponentProps<'select'> & { label: string }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select {...props} id={id}>
        {children}
      </select>
    </div>
  );
}

export function FormDialog({
  title,
  submitLabel,
  close,
  save,
  children,
  danger,
  confirmation,
}: {
  title: string;
  submitLabel: string;
  close: () => void;
  save: () => Promise<void | boolean>;
  children: ReactNode;
  danger?: boolean;
  confirmation?: string;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open
      title={title}
      onClose={close}
      dismissible={!busy}
      initialFocus={danger ? cancel : undefined}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || (confirmation && typed !== confirmation)) return;
          setBusy(true);
          setError('');
          void Promise.resolve()
            .then(save)
            .then(
              (saved) => {
                if (saved === false) setBusy(false);
                else close();
              },
              (reason: unknown) => {
                setBusy(false);
                setError(
                  planningMessage(
                    reason,
                    'This change couldn’t be saved. Try again.',
                  ),
                );
              },
            );
        }}
      >
        {children}
        {confirmation && (
          <Input
            label={'Type ' + confirmation + ' to confirm'}
            autoComplete="off"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button
            ref={cancel}
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={Boolean(confirmation && typed !== confirmation)}
          >
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function usePlanningAction() {
  const [busy, setBusy] = useState(false);
  const block = useRef(false);
  const toast = useToast();
  async function run(operation: () => Promise<unknown>, success?: string) {
    if (block.current) return false;
    block.current = true;
    setBusy(true);
    try {
      await operation();
      if (success) toast({ kind: 'success', message: success });
      return true;
    } catch (reason) {
      toast({
        kind: 'error',
        message: planningMessage(
          reason,
          'This change couldn’t be saved. Try again.',
        ),
      });
      return false;
    } finally {
      setBusy(false);
      block.current = false;
    }
  }
  return { busy, run };
}

type LinkOption = Awaited<
  ReturnType<typeof planningRepository.linkOptions>
>[number];

function useRecords() {
  const { workspace } = useSettings();
  const read = useCallback(
    () => planningRepository.linkOptions(workspace.workspaceId),
    [workspace.workspaceId],
  );
  return useLiveData(read);
}

const matchLink = (left: RecordLink, right: RecordLink) =>
  left.kind === right.kind && left.id === right.id;
const recordLabels = { note: 'Note', pdf: 'PDF', sheet: 'Sheet' };
const recordPaths = { note: '/notes/', pdf: '/library/', sheet: '/sheets/' };
const linkName = (link: RecordLink) => recordLabels[link.kind];

function LinkEditor({
  chosen,
  change,
}: {
  chosen: RecordLink[];
  change: (links: RecordLink[]) => void;
}) {
  const records = useRecords();
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const matches = (records?.data ?? [])
    .filter(
      (option) =>
        option.label.toLocaleLowerCase().includes(term) &&
        !chosen.some((item) => matchLink(item, option)),
    )
    .slice(0, 10);
  return (
    <div className={styles.links}>
      <Input
        label="Find a note, PDF, or sheet"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {!records && <p role="status">Looking for linked records…</p>}
      {records?.failed && (
        <p role="alert">
          Link choices couldn’t be loaded. You can still save this item.
        </p>
      )}
      {records?.data &&
        (matches.length ? (
          <ul className={styles.linkChoices}>
            {matches.map(({ kind, id, label }) => (
              <li key={kind + id}>
                <Button
                  variant="quiet"
                  onClick={() => change([...chosen, { kind, id, label }])}
                >
                  {linkName({ kind, id, label })} · {label}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No available records match.</p>
        ))}
    </div>
  );
}

export function LinkFields({
  chosen,
  change,
}: {
  chosen: RecordLink[];
  change: (next: RecordLink[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.links}>
      {chosen.length > 0 && (
        <ul className={styles.linkChoices} aria-label="Selected links">
          {chosen.map((link) => (
            <li key={link.kind + link.id}>
              <span>
                {linkName(link)} · {link.label}
              </span>
              <Button
                variant="quiet"
                aria-label={'Remove link to ' + link.label}
                onClick={() =>
                  change(chosen.filter((item) => !matchLink(item, link)))
                }
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Link a note, PDF, or sheet
      </Button>
      {open && <LinkEditor chosen={chosen} change={change} />}
    </div>
  );
}

export function RelatedRecords({
  links,
  goalId,
}: {
  links: RecordLink[];
  goalId?: string;
}) {
  const records = useRecords();
  const options = records?.data;
  const reverseLinks = goalId
    ? (options ?? []).filter((item) => item.goalId === goalId)
    : [];
  const items = [
    ...links,
    ...reverseLinks.filter(
      (item) => !links.some((link) => matchLink(link, item)),
    ),
  ];
  return (
    <div className={styles.links}>
      {!records ? (
        <Skeleton label="Finding linked records" />
      ) : records.failed ? (
        <p role="alert">Linked records couldn’t be loaded.</p>
      ) : items.length ? (
        <ul className={styles.linkChoices}>
          {items.map((item) => {
            const live: LinkOption | undefined = options?.find((option) =>
              matchLink(option, item),
            );
            return (
              <li key={item.kind + item.id}>
                {live ? (
                  <Link
                    to={recordPaths[item.kind] + encodeURIComponent(item.id)}
                  >
                    {linkName(item)} · {live.label}
                  </Link>
                ) : (
                  <span className={styles.badge}>
                    {linkName(item)} · {item.label} · No longer available
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Link a note, PDF, or sheet to keep related work close.</p>
      )}
    </div>
  );
}

export function LoadFailure({
  label,
  retry,
}: {
  label: string;
  retry: () => void;
}) {
  return (
    <Card>
      <EmptyState
        title={label + ' couldn’t open'}
        description="Check that this browser can access Liminal’s local storage, then try again."
        action={
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        }
      />
    </Card>
  );
}
