import { useLayoutEffect, useRef } from 'react';
import type { CoachMessage } from '../../db/models';
import { Button } from '../../shared/ui/controls';
import { CoachReplyActions } from './coach-reply-actions';
import styles from './coach.module.css';

export function CoachThread({
  messages,
  streaming,
  workspaceId,
  retry,
  canRetry,
}: {
  messages: readonly CoachMessage[];
  streaming?: { id: string; text: string };
  workspaceId: string;
  retry: (text: string) => void;
  canRetry: boolean;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const replies = Map.groupBy(
    messages.filter(({ role }) => role === 'assistant'),
    ({ turnId }) => turnId,
  );
  useLayoutEffect(() => {
    const element = scroll.current;
    if (element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [messages, streaming]);
  return (
    <div
      ref={scroll}
      className={styles.thread}
      role="region"
      aria-label="Chat messages"
      tabIndex={0}
      onScroll={(event) => {
        const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
        pinned.current = scrollHeight - scrollTop - clientHeight < 32;
      }}
    >
      {messages
        .filter(({ role }) => role === 'user')
        .map((user) => {
          const reply = replies.get(user.turnId)?.at(-1);
          const active = streaming?.id === user.turnId;
          const state = reply?.state;
          return (
            <div className={styles.turn} key={user.turnId}>
              <article className={styles.userMessage} aria-label="Your message">
                <h3>You</h3>
                <p>{user.text}</p>
              </article>
              {active ? (
                <article
                  className={styles.coachMessage}
                  aria-label="Reply in progress"
                >
                  <h3>Coach</h3>
                  <p>{streaming.text || 'Preparing reply…'}</p>
                </article>
              ) : (
                <article
                  className={styles.coachMessage}
                  aria-label="Coach reply"
                >
                  <h3>Coach</h3>
                  {reply?.text && <p>{reply.text}</p>}
                  {!reply && <p>This reply was interrupted.</p>}
                  {state === 'stopped' && (
                    <p className={styles.messageState}>Stopped reply</p>
                  )}
                  {state === 'failed' && <p>No reply was received.</p>}
                  {state === 'complete' && reply?.text && (
                    <CoachReplyActions
                      text={reply.text}
                      workspaceId={workspaceId}
                    />
                  )}
                  <Button
                    variant="quiet"
                    disabled={!canRetry}
                    onClick={() => retry(user.text)}
                  >
                    {state === 'complete'
                      ? 'Regenerate reply'
                      : 'Retry message'}
                  </Button>
                </article>
              )}
            </div>
          );
        })}
    </div>
  );
}
