import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../app/settings-context';
import type { ContextCategory } from '../../db/models';
import { Button } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Card } from '../../shared/ui/surfaces';
import { contextCategories } from './coach-context';
import { coachRepository } from './coach-repository';
import {
  supportDirectory,
  supportRegions,
  suggestSupportRegion,
} from './support-resources';
import styles from './coach.module.css';

export function CoachPrivacyNotice() {
  return (
    <p>
      Growth Coach helps you plan and reflect. It isn’t therapy or medical care.
      In a connected session, the chosen AI provider receives the message and
      only the context you confirm. Its terms govern retention and charges.
    </p>
  );
}

export function CoachPermissions({ focus = false }: { focus?: boolean }) {
  const heading = useRef<HTMLLegendElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  const { device } = useSettings();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function change(category: ContextCategory, enabled: boolean) {
    setPending(true);
    setError('');
    try {
      await coachRepository.setCategory(category, enabled);
    } catch {
      setError('Your sharing preference couldn’t be saved. Try again.');
    } finally {
      setPending(false);
    }
  }
  return (
    <Card>
      <fieldset className={styles.fieldset} disabled={pending}>
        <legend ref={heading} tabIndex={-1}>
          What the Coach can see
        </legend>
        <p>
          These categories can appear in a preview. Every send requires your
          approval. You choose the text of any note excerpt.
        </p>
        {Object.entries(contextCategories).map(([key, label]) => {
          const category = key as ContextCategory;
          return (
            <label className={styles.option} key={category}>
              <input
                type="checkbox"
                checked={device.allowedContext.includes(category)}
                onChange={(event) =>
                  void change(category, event.target.checked)
                }
              />
              {label}
            </label>
          );
        })}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </fieldset>
    </Card>
  );
}

export function SupportDialog({
  crisis,
  close,
}: {
  crisis: boolean;
  close: () => void;
}) {
  const { device } = useSettings();
  const [region, setRegion] = useState(
    device.helpRegion ?? suggestSupportRegion(navigator.languages),
  );
  const [error, setError] = useState('');
  const safeFocus = useRef<HTMLHeadingElement>(null);
  const resource = supportRegions.find((entry) => entry.country === region);
  return (
    <Dialog
      open
      title="Find support now"
      onClose={close}
      initialFocus={safeFocus}
    >
      <div className={styles.stack}>
        <h3 ref={safeFocus} tabIndex={-1}>
          {crisis
            ? 'You deserve support right now'
            : 'You can reach out anytime'}
        </h3>
        {crisis && (
          <p>
            Your message stayed in this draft. It wasn’t sent or saved to chat
            history.
          </p>
        )}
        <p>
          If you might hurt yourself soon or are in immediate danger, call your
          local emergency services now. If you can, ask someone you trust nearby
          to stay with you while you get help.
        </p>
        <p>
          You don’t have to explain everything. You can say, “I’m having a hard
          time and I need someone with me.”
        </p>
        <label className={styles.field}>
          Country or region
          <select
            value={region}
            onChange={(event) => {
              const value = event.target.value;
              setRegion(value);
              setError('');
              void coachRepository
                .setHelpRegion(value)
                .catch(() =>
                  setError('Your region preference couldn’t be saved.'),
                );
            }}
          >
            <option value="">Another country or region</option>
            {supportRegions.map(({ country, label }) => (
              <option key={country} value={country}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {resource && (
          <p>
            <a href={resource.phoneUrl}>
              Call {resource.service} on {resource.phone}
            </a>
            {' · '}
            <a href={resource.source} target="_blank" rel="noopener noreferrer">
              Official website (opens in a new tab)
            </a>
          </p>
        )}
        <p>
          <a href={supportDirectory} target="_blank" rel="noopener noreferrer">
            Find a Helpline (opens in a new tab)
          </a>
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div>
          <Button variant="secondary" onClick={close}>
            Back to Coach
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function ClearChatDialog({
  title = 'Clear chat history',
  clear,
  close,
}: {
  title?: string;
  clear: () => void | Promise<void>;
  close: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setBusy(true);
    try {
      await clear();
      close();
    } catch {
      setError('Chat history couldn’t be cleared. Try again.');
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title={title}
      onClose={close}
      initialFocus={cancel}
      dismissible={!busy}
    >
      <p>
        This removes all Growth Coach messages stored in this browser. A
        provider may keep its own copy of messages it received.
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button
          variant="secondary"
          ref={cancel}
          disabled={busy}
          onClick={close}
        >
          Cancel
        </Button>
        <Button variant="danger" loading={busy} onClick={() => void confirm()}>
          Clear history
        </Button>
      </div>
    </Dialog>
  );
}
