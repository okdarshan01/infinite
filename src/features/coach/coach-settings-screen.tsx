import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSettings } from '../../app/settings-context';
import { Button, Input } from '../../shared/ui/controls';
import { Card } from '../../shared/ui/surfaces';
import {
  CoachPermissions,
  CoachPrivacyNotice,
  ClearChatDialog,
} from './coach-panels';
import {
  CoachFailure,
  createCompatibleProvider,
  destinationUrl,
} from './coach-provider';
import { coachRepository } from './coach-repository';
import { mockCoachBuild, useCoachSession } from './coach-session';
import styles from './coach.module.css';

function MockProviderSettings() {
  const { connection, connect, disconnect } = useCoachSession();
  const [model, setModel] = useState(
    connection?.destination.model ?? 'mock-coach',
  );
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [testing, setTesting] = useState(false);
  const test = useRef<AbortController>(null);
  useEffect(() => () => test.current?.abort(), []);

  async function testConnection() {
    if (!connection || test.current) return;
    const controller = new AbortController();
    test.current = controller;
    setStatus('');
    setError('');
    setTesting(true);
    try {
      const { destination, key } = connection;
      for await (const event of createCompatibleProvider(destination).stream(
        {
          model: destination.model,
          stream: true,
          messages: [{ role: 'user', content: 'Reply with Ready.' }],
        },
        key,
        controller.signal,
      )) {
        if (event.type === 'complete') setStatus('The mock provider replied.');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(
          error instanceof CoachFailure
            ? error.message
            : 'The connection test couldn’t finish. Try again.',
        );
      }
    } finally {
      if (test.current === controller) {
        test.current = null;
        setTesting(false);
      }
    }
  }

  return (
    <div className={styles.stack}>
      <p>
        This test build connects only to its mock provider. Use a synthetic key.
        The key stays in this tab’s memory and clears on reload or when you
        change models.
      </p>
      <p className={styles.destination}>
        Destination{' '}
        {destinationUrl({
          origin: location.origin,
          path: import.meta.env.BASE_URL + 'coach-test/chat/completions',
          model,
        })}
      </p>
      <form
        className={styles.stack}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const key = String(new FormData(form).get('key') ?? '').trim();
          if (
            !/^[\w.-]{8,200}$/.test(key) ||
            !/^[\w.:/-]{1,160}$/.test(model)
          ) {
            setError(
              'Enter a model name and a synthetic key with at least eight characters.',
            );
            return;
          }
          test.current?.abort();
          connect({
            destination: {
              origin: location.origin,
              path: import.meta.env.BASE_URL + 'coach-test/chat/completions',
              model,
            },
            key,
          });
          form.reset();
          setError('');
          setStatus('Session key set.');
        }}
      >
        <Input
          label="Model name"
          value={model}
          maxLength={160}
          required
          onChange={(event) => {
            setModel(event.target.value);
            test.current?.abort();
            disconnect();
            setStatus('');
          }}
        />
        <Input
          label="Session key"
          type="password"
          name="key"
          autoComplete="new-password"
          required
          maxLength={200}
        />
        <div className={styles.actions}>
          <Button type="submit">Set session key</Button>
          {connection && (
            <>
              <Button
                variant="secondary"
                loading={testing}
                onClick={() => void testConnection()}
              >
                Test connection
              </Button>
              <Button
                variant="quiet"
                onClick={() => {
                  test.current?.abort();
                  disconnect();
                  setError('');
                  setStatus('Session key removed.');
                }}
              >
                Remove key
              </Button>
            </>
          )}
        </div>
      </form>
      {connection && (
        <p>
          Test connection sends only a short test message to the mock provider.
        </p>
      )}
      <p role="status">{status}</p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function CoachSettingsScreen() {
  const { workspace, device } = useSettings();
  const [params] = useSearchParams();
  const [confirmClear, setConfirmClear] = useState(false);
  const [noticeError, setNoticeError] = useState('');
  return (
    <div className={styles.page}>
      <Link to="/coach">Back to Growth Coach</Link>
      <Card className={styles.stack}>
        <h2>Provider and session key</h2>
        <CoachPrivacyNotice />
        {mockCoachBuild && device.coachNoticeAccepted ? (
          <MockProviderSettings />
        ) : (
          <p>
            {mockCoachBuild
              ? 'Read and accept the notice from Growth Coach to continue.'
              : 'Live provider setup is unavailable in this release. Reflection and support are available offline.'}
          </p>
        )}
        {!device.coachNoticeAccepted && !mockCoachBuild && (
          <>
            <div>
              <Button
                onClick={() => {
                  void coachRepository
                    .acceptNotice()
                    .catch(() =>
                      setNoticeError(
                        'The notice preference couldn’t be saved.',
                      ),
                    );
                }}
              >
                Got it
              </Button>
            </div>
            {noticeError && <p role="alert">{noticeError}</p>}
          </>
        )}
      </Card>
      <CoachPermissions focus={params.get('panel') === 'context'} />
      <Card className={styles.stack}>
        <h2>Local chat history</h2>
        <p>
          Confirmed chat messages and completed replies are saved in this
          browser. Stopped replies carry a label. Local reflection drafts clear
          when you close or reload this tab.
        </p>
        <div>
          <Button variant="secondary" onClick={() => setConfirmClear(true)}>
            Clear chat history
          </Button>
        </div>
      </Card>
      {confirmClear && (
        <ClearChatDialog
          close={() => setConfirmClear(false)}
          clear={async () => {
            await coachRepository.clear(workspace.workspaceId);
          }}
        />
      )}
    </div>
  );
}
