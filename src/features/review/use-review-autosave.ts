import { useCallback, useEffect, useRef, useState } from 'react';
import { registerPendingEdits } from '../../app/pending-edits';
import type { ReviewAnswers, WeeklyReview } from '../../db/models';
import { reviewAnswers } from './review-domain';
import { ReviewConflict, reviewRepository } from './review-repository';

type SaveState = 'saved' | 'saving' | 'error';
const saveDelay = 300;

export function useReviewAutosave(
  review: WeeklyReview,
  recovered: ReviewAnswers | undefined,
  onSaved: (review: WeeklyReview) => void,
) {
  const [draft, setDraft] = useState(() => recovered ?? reviewAnswers(review));
  const [status, setStatus] = useState<SaveState>(
    recovered ? 'saving' : 'saved',
  );
  const [error, setError] = useState('');
  const [recoveredDraft] = useState(Boolean(recovered));
  const mounted = useRef(false);
  const current = useRef(review);
  const latest = useRef(draft);
  const dirty = useRef(Boolean(recovered));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  const report = useCallback((reason: unknown) => {
    if (!mounted.current) return;
    const message =
      reason instanceof ReviewConflict
        ? reason.message
        : reason &&
            typeof reason === 'object' &&
            'name' in reason &&
            reason.name === 'QuotaExceededError'
          ? 'Browser storage is full. Your reflection is still here. Free space, then try again.'
          : 'We couldn’t save your reflection. Your writing is still here.';
    setStatus('error');
    setError(message);
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const save = pending.current.then(async () => {
      try {
        while (dirty.current) {
          const answers = latest.current;
          current.current = await reviewRepository.update(
            current.current,
            answers,
          );
          if (latest.current === answers) {
            dirty.current = false;
            if (mounted.current) {
              onSaved(current.current);
              setStatus('saved');
              setError('');
            }
          }
        }
        return true;
      } catch (reason) {
        report(reason);
        return false;
      }
    });
    pending.current = save;
    return save;
  }, [onSaved, report]);

  function change(patch: Partial<ReviewAnswers>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    dirty.current = true;
    setDraft(next);
    setStatus('saving');
    setError('');
    pending.current = pending.current.then(async () => {
      if (dirty.current && latest.current === next) {
        try {
          await reviewRepository.stage(current.current, next);
        } catch (reason) {
          report(reason);
        }
      }
    });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), saveDelay);
  }

  useEffect(() => {
    mounted.current = true;
    if (dirty.current) void flush();
    const unregister = registerPendingEdits(flush);
    const onPageHide = () => {
      void flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onPageHide();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted.current = false;
      unregister();
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      onPageHide();
    };
  }, [flush]);

  return {
    draft,
    status,
    error,
    change,
    flush,
    recoveredDraft,
    getSaved: () => current.current,
  };
}
