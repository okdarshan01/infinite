import { useEffect, useRef, useState } from 'react';
import type { CoachMessage } from '../../db/models';
import { buildCoachContext } from './coach-context';
import { readContext } from './coach-context-data';
import { isCrisis } from './coach-policy';
import {
  CoachFailure,
  createCompatibleProvider,
  redactKey,
} from './coach-provider';
import { coachRepository } from './coach-repository';
import { mockCoachBuild, useCoachSession } from './coach-session';

interface Preview {
  snapshot: Awaited<ReturnType<typeof readContext>>;
  connection: NonNullable<ReturnType<typeof useCoachSession>['connection']>;
  workspaceId: string;
  message: string;
  excluded: string[];
}

export function useCoachTurn(workspaceId: string) {
  const { connection } = useCoachSession();
  const [preview, setPreview] = useState<Preview>();
  const [crisis, setCrisis] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState<{ id: string; text: string }>();
  const [preparing, setPreparing] = useState(false);
  const active = useRef<AbortController>(null);
  const preparingRef = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, []);

  const confirmation =
    preview &&
    connection &&
    preview.connection === connection &&
    preview.workspaceId === workspaceId
      ? buildCoachContext({
          ...preview.snapshot,
          model: connection.destination.model,
          message: preview.message,
          excluded: preview.excluded,
        })
      : undefined;

  async function prepare(message: string, noteId?: string, selection?: string) {
    setError('');
    setStatus('');
    setPreview(undefined);
    if (!message.trim() || active.current || preparingRef.current) return;
    if (isCrisis(message)) {
      setCrisis(true);
      return;
    }
    if (!mockCoachBuild || !connection) {
      setStatus('Reflection stays in this tab. You can keep writing.');
      return;
    }
    if (!navigator.onLine) {
      setError(new CoachFailure('offline').message);
      return;
    }
    preparingRef.current = true;
    setPreparing(true);
    try {
      const snapshot = await readContext(workspaceId, noteId, selection);
      if (
        selection &&
        !snapshot.items.some(({ category }) => category === 'notes')
      ) {
        setError(
          'That excerpt no longer matches the note. Select it again or remove it.',
        );
        return;
      }
      const result = buildCoachContext({
        ...snapshot,
        message,
        model: connection.destination.model,
      });
      if (result.tooLong) {
        setError(
          'This message is too long. Shorten it before opening the preview.',
        );
      } else if (
        result.request.messages.some(({ content }) =>
          content.includes(connection.key),
        )
      ) {
        setError(
          'Your session key appears in the message or context. Remove it before continuing.',
        );
      } else {
        setPreview({
          snapshot,
          message,
          workspaceId,
          connection,
          excluded: [],
        });
      }
    } catch {
      setError(
        'Your context couldn’t be prepared. Your draft is still here. Try again.',
      );
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
  }

  async function send(onComplete: () => void) {
    if (
      !mockCoachBuild ||
      !connection ||
      !preview ||
      !confirmation ||
      confirmation.tooLong ||
      active.current
    )
      return;
    if (!navigator.onLine) {
      setPreview(undefined);
      setError(new CoachFailure('offline').message);
      return;
    }

    const { destination, key } = connection;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setPreview(undefined);
    setStatus('Sending message…');
    setError('');
    let turnId: string | undefined;
    let received = '';
    let terminal: CoachMessage['state'] = 'failed';
    let notice = '';
    let failure = '';
    try {
      turnId = await coachRepository.begin(
        workspaceId,
        preview.message,
        preview.snapshot,
      );
      controller.signal.throwIfAborted();
      setStream({ id: turnId, text: '' });
      for await (const event of createCompatibleProvider(destination).stream(
        confirmation.request,
        key,
        controller.signal,
      )) {
        if (event.type === 'text') {
          received += event.text;
          setStatus('Coach is replying…');
          setStream({ id: turnId, text: redactKey(received, key, true) });
        } else {
          terminal = 'complete';
          notice = 'Reply complete.';
        }
      }
    } catch (error) {
      if (controller.signal.aborted) {
        terminal = 'stopped';
        notice = 'Reply stopped.';
      } else if (error instanceof CoachFailure) {
        terminal = received ? 'stopped' : 'failed';
        failure = error.message;
      } else {
        failure =
          'The workspace changed or the message couldn’t be saved. Review a fresh preview and try again.';
      }
    } finally {
      if (turnId) {
        try {
          await coachRepository.finish(
            workspaceId,
            turnId,
            redactKey(received, key, terminal !== 'complete'),
            terminal,
          );
          if (terminal === 'complete' && mounted.current) onComplete();
        } catch {
          failure =
            'The reply couldn’t be saved. Your message remains in the draft.';
        }
      }
      active.current = null;
      if (mounted.current) {
        setStream(undefined);
        setBusy(false);
        setError(failure);
        setStatus(notice);
      }
    }
  }

  return {
    prepare,
    send,
    busy,
    preparing,
    stream,
    status,
    error,
    crisis,
    stop: () => active.current?.abort(),
    closeCrisis: () => setCrisis(false),
    preview: confirmation && !confirmation.tooLong ? confirmation : undefined,
    destination: connection?.destination,
    closePreview: () => setPreview(undefined),
    exclude: (id: string) =>
      setPreview((current) =>
        current ? { ...current, excluded: [...current.excluded, id] } : current,
      ),
  };
}
