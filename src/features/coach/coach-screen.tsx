import { useCallback, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { useLiveData } from '../../shared/lib/use-live-data';
import { Button, Textarea } from '../../shared/ui/controls';
import { Icon } from '../../shared/ui/icons';
import { Card, Skeleton } from '../../shared/ui/surfaces';
import { notesRepository } from '../notes/notes-repository';
import { contextCategories } from './coach-context';
import {
  ClearChatDialog,
  CoachPrivacyNotice,
  SupportDialog,
} from './coach-panels';
import { coachPrompts } from './coach-policy';
import { CoachPreview } from './coach-preview';
import { coachRepository } from './coach-repository';
import { mockCoachBuild, useCoachSession } from './coach-session';
import { CoachThread } from './coach-thread';
import { useCoachTurn } from './use-coach-turn';
import styles from './coach.module.css';

export default function CoachScreen() {
  const {
    device,
    workspace: { workspaceId },
  } = useSettings();
  const { connection, draft, setDraft } = useCoachSession();
  const [params, setParams] = useSearchParams();
  const [support, setSupport] = useState(false);
  const [localError, setLocalError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [noteId, setNoteId] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const turn = useCoachTurn(workspaceId);
  const isConnected =
    mockCoachBuild && Boolean(device.coachNoticeAccepted && connection);
  const canAttach = isConnected && device.allowedContext.includes('notes');
  const read = useCallback(
    async () => ({
      messages: await coachRepository.thread(workspaceId),
      attempt,
    }),
    [workspaceId, attempt],
  );
  const notesRead = useCallback(
    async () =>
      canAttach
        ? (await notesRepository.list(workspaceId)).map((note) => ({
            id: note.noteId,
            title: note.title.trim() || 'Untitled note',
          }))
        : [],
    [canAttach, workspaceId],
  );
  const thread = useLiveData(read);
  const notes = useLiveData(notesRead);
  const startFresh = params.get('action') === 'new';
  const sharing = device.allowedContext
    .map((category) => contextCategories[category])
    .filter(Boolean);
  const prepare = (text: string) => {
    if (turn.busy || turn.preparing || !text.trim()) return;
    setDraft(text);
    setLocalError('');
    void turn.prepare(
      text,
      canAttach ? noteId : undefined,
      canAttach ? excerpt : undefined,
    );
  };

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <div className={styles.sharing}>
          <Icon name="lock" size={17} />
          <p>
            {isConnected
              ? sharing.length
                ? 'Available for preview · ' + sharing.join(', ')
                : 'Workspace sharing is off'
              : 'Offline reflection · Nothing shared'}
          </p>
        </div>
        <div className={styles.actions}>
          <Link to="/settings/coach">Coach settings</Link>
          <Button variant="secondary" onClick={() => setSupport(true)}>
            Need support now?
          </Button>
        </div>
      </div>

      {!device.coachNoticeAccepted && (
        <Card className={styles.notice}>
          <h2>Before you begin</h2>
          <CoachPrivacyNotice />
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                setLocalError('');
                void coachRepository
                  .acceptNotice()
                  .catch(() =>
                    setLocalError('The notice preference couldn’t be saved.'),
                  );
              }}
            >
              Got it
            </Button>
          </div>
        </Card>
      )}

      <Card className={styles.chat}>
        {!thread && <Skeleton label="Opening chat history" />}
        {thread?.failed && (
          <div className={styles.stack}>
            <p role="alert" className={styles.error}>
              Chat history couldn’t be opened. You can still write a reflection.
            </p>
            <div>
              <Button
                variant="secondary"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </Button>
            </div>
          </div>
        )}
        {thread?.data?.messages.length ? (
          <CoachThread
            messages={thread.data.messages}
            streaming={turn.stream}
            canRetry={isConnected && !turn.busy && !turn.preparing}
            workspaceId={workspaceId}
            retry={(text) => {
              prepare(text);
              textarea.current?.focus();
            }}
          />
        ) : (
          <div className={styles.intro}>
            <div className={styles.mark}>
              <Icon name="coach" size={26} />
            </div>
            <h2>Make space for your next step</h2>
            <p>
              {isConnected
                ? 'Start with a question or choose a prompt.'
                : 'Live chat is unavailable. Use a prompt to reflect on what you’re learning and what you’d like to try next.'}
            </p>
            {mockCoachBuild && device.coachNoticeAccepted && !isConnected && (
              <p>
                <Link to="/settings/coach">
                  Set a session key to try mock chat
                </Link>
              </p>
            )}
            <ul className={styles.prompts}>
              {coachPrompts.map((prompt) => (
                <li key={prompt.label}>
                  <Button
                    variant="secondary"
                    disabled={turn.busy || turn.preparing}
                    onClick={() => {
                      setDraft(prompt.text);
                      textarea.current?.focus();
                    }}
                  >
                    {prompt.label}
                  </Button>
                  {'goals' in prompt &&
                    isConnected &&
                    !device.allowedContext.includes('goals') && (
                      <Link to="/settings/coach?panel=context">
                        Allow goal summaries
                      </Link>
                    )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            prepare(draft);
          }}
        >
          {canAttach && (
            <details className={styles.stack}>
              <summary>Attach a note excerpt</summary>
              <p>
                Choose a note and paste only the passage you want this message
                to include. The full note stays on this device.
              </p>
              <label className={styles.field}>
                Note
                <select
                  value={noteId}
                  onChange={(event) => {
                    setNoteId(event.target.value);
                    setExcerpt('');
                  }}
                >
                  <option value="">Choose a note</option>
                  {notes?.data?.map(({ id, title }) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              <Textarea
                label="Passage to include"
                value={excerpt}
                maxLength={800}
                rows={2}
                disabled={!noteId || turn.busy || turn.preparing}
                onChange={(event) => setExcerpt(event.target.value)}
              />
              {notes?.failed && (
                <p className={styles.error} role="alert">
                  Notes couldn’t be loaded.
                </p>
              )}
            </details>
          )}
          <Textarea
            label={isConnected ? 'Your message' : 'Your reflection'}
            ref={textarea}
            value={draft}
            maxLength={4000}
            rows={4}
            readOnly={turn.busy || turn.preparing}
            hint={
              isConnected
                ? 'Enter opens the send preview. Shift+Enter starts a new line.'
                : 'This draft stays in this tab and clears when you close or reload it.'
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                isConnected
              ) {
                event.preventDefault();
                prepare(draft);
              }
            }}
          />
          <div className={styles.actions}>
            {turn.busy ? (
              <Button variant="secondary" onClick={turn.stop}>
                Stop generating
              </Button>
            ) : (
              <>
                <Button
                  type="submit"
                  disabled={!draft.trim()}
                  loading={turn.preparing}
                >
                  {isConnected ? 'Preview message' : 'Review reflection'}
                </Button>
                {thread?.data?.messages.length ? (
                  <Button
                    variant="quiet"
                    onClick={() => setParams({ action: 'new' })}
                  >
                    New conversation
                  </Button>
                ) : null}
              </>
            )}
          </div>
          <p className={styles.status} role="status">
            {turn.status}
          </p>
          {(turn.error || localError) && (
            <p className={styles.error} role="alert">
              {turn.error || localError}
            </p>
          )}
        </form>
      </Card>

      {(support || turn.crisis) && (
        <SupportDialog
          crisis={turn.crisis}
          close={() => {
            setSupport(false);
            turn.closeCrisis();
          }}
        />
      )}
      {turn.preview && turn.destination && (
        <CoachPreview
          {...turn.preview}
          destination={turn.destination}
          busy={turn.busy}
          close={turn.closePreview}
          exclude={turn.exclude}
          send={() =>
            void turn.send(() => {
              setDraft('');
              setNoteId('');
              setExcerpt('');
              textarea.current?.focus();
            })
          }
        />
      )}
      {startFresh && (
        <ClearChatDialog
          title="Start a new conversation"
          close={() => setParams({}, { replace: true })}
          clear={async () => {
            turn.stop();
            await coachRepository.clear(workspaceId);
            setDraft('');
            setNoteId('');
            setExcerpt('');
          }}
        />
      )}
    </div>
  );
}
