import { useRef } from 'react';
import type { ContextItem } from './coach-context';
import { contextCategories } from './coach-context';
import type { CoachRequest, Destination } from './coach-provider';
import { destinationUrl } from './coach-provider';
import { Button } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import styles from './coach.module.css';

export function CoachPreview({
  request,
  included,
  trimmed,
  destination,
  close,
  exclude,
  send,
  busy,
}: {
  request: CoachRequest;
  included: readonly ContextItem[];
  trimmed: number;
  destination: Destination;
  close: () => void;
  exclude: (id: string) => void;
  send: () => void;
  busy: boolean;
}) {
  const heading = useRef<HTMLParagraphElement>(null);
  return (
    <Dialog
      open
      title="Preview what will be sent"
      onClose={close}
      initialFocus={heading}
      dismissible={!busy}
    >
      <div className={styles.stack}>
        <p ref={heading} tabIndex={-1}>
          Review this message and all workspace context before you approve this
          send.
        </p>
        <dl className={styles.previewDetails}>
          <dt>Destination</dt>
          <dd>{destinationUrl(destination)}</dd>
          <dt>Model</dt>
          <dd>{request.model}</dd>
          <dt>Response</dt>
          <dd>Streamed</dd>
        </dl>
        <h3>Your message</h3>
        <div className={styles.previewText} data-testid="coach-preview-message">
          {request.messages.at(-1)?.content}
        </div>
        <h3>Workspace information</h3>
        {included.length ? (
          <>
            <div
              className={styles.previewText}
              data-testid="coach-preview-context"
            >
              {request.messages[1].content}
            </div>
            <ul className={styles.contextItems}>
              {included.map(({ id, text, category }, index) => (
                <li key={id}>
                  <span>
                    {contextCategories[category]} · {text}
                  </span>
                  <Button
                    variant="quiet"
                    disabled={busy}
                    aria-label={`Remove context item ${index + 1}`}
                    onClick={() => exclude(id)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No workspace data will be sent.</p>
        )}
        {trimmed > 0 && (
          <p>
            {trimmed} {trimmed === 1 ? 'item was' : 'items were'} left out to
            keep the request within its size limit.
          </p>
        )}
        <details>
          <summary>Coach instructions</summary>
          <div
            className={styles.previewText}
            data-testid="coach-preview-system"
          >
            {request.messages[0].content}
          </div>
        </details>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Back to message
          </Button>
          <Button loading={busy} onClick={send}>
            Confirm and send
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
