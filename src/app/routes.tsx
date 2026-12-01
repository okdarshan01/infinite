import { lazy, Suspense, useEffect, useState } from 'react';
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router';
import { SettingsScreen } from '../features/settings/settings-screen';
import {
  clearRecoveryStorage,
  observeBackupOperations,
  handleErasureResult,
} from '../backup/operations';
import type { BackupOperation } from '../backup/operations';
import styles from './shell.module.css';
import { Icon } from '../shared/ui/icons';
import { Card, EmptyState, Skeleton } from '../shared/ui/surfaces';
import { ToastProvider } from '../shared/ui/toast';
import { Onboarding } from './onboarding';
import { PwaUpdates } from './pwa-updates';
import { useSettings } from './settings-context';
import { Shell } from './shell';

const BackupScreen = lazy(() => import('../features/settings/backup-screen'));

const LibraryScreen = lazy(() => import('../features/library/library-screen'));
const ReaderScreen = lazy(() => import('../features/library/reader-screen'));
const LibrarySearchResults = lazy(
  () => import('../features/library/library-search'),
);

const GoalsScreen = lazy(() => import('../features/goals/goals-screen'));
const SheetsList = lazy(() => import('../features/sheets/sheet-list'));
const SheetScreen = lazy(() => import('../features/sheets/sheet-screen'));
const HabitsScreen = lazy(() => import('../features/habits/habits-screen'));
const CalendarScreen = lazy(
  () => import('../features/calendar/calendar-screen'),
);
const PlanningSearchResults = lazy(
  () => import('../features/planning/planning-search'),
);

const CoachScreen = lazy(() => import('../features/coach/coach-screen'));
const CoachSettingsScreen = lazy(
  () => import('../features/coach/coach-settings-screen'),
);

const NotesScreen = lazy(() => import('../features/notes/notes-screen'));

const ReviewScreen = lazy(() => import('../features/review/review-screen'));
const ReviewSearchResults = lazy(
  () => import('../features/review/review-search'),
);

function NotFound() {
  return (
    <Card>
      <EmptyState
        title="We couldn’t find that page"
        description="The address may have changed. Return to Notes to continue."
        icon={<Icon name="info" />}
        action={<Link to="/notes">Go to Notes</Link>}
      />
    </Card>
  );
}

function LegacyHabitsRoute() {
  const { pathname, search, hash } = useLocation();
  return (
    <Navigate
      to={'/habits' + pathname.slice('/sheets'.length) + search + hash}
      replace
    />
  );
}

function Start() {
  const { workspace } = useSettings();
  return (
    <Navigate replace to={workspace.onboarded ? '/notes' : '/onboarding'} />
  );
}

export function AppRoutes() {
  const [busy, setBusy] = useState<BackupOperation>();
  useEffect(
    () =>
      observeBackupOperations((event) => {
        setBusy(event.action === 'start' ? event.kind : undefined);
        if (event.action === 'end' && event.committed) {
          if (event.kind === 'restore') window.location.reload();
          else if (event.kind === 'erase') {
            clearRecoveryStorage();
            handleErasureResult();
          }
        }
      }),
    [],
  );
  return (
    <HashRouter>
      <ToastProvider>
        {busy && (
          <p role="status" className={styles.recoveryStatus}>
            {busy === 'restore'
              ? 'A restore is in progress in another tab. Editing will resume when it finishes.'
              : busy === 'erase'
                ? 'Workspace data is being erased in another tab.'
                : 'A backup is in progress in another tab. Editing will resume when it finishes.'}
          </p>
        )}
        <div inert={busy !== undefined}>
          <Routes>
            <Route path="/" element={<Start />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/sheets/*" element={<LegacyHabitsRoute />} />
            <Route element={<Shell />}>
              <Route
                path="/notes/:noteId?"
                element={
                  <Suspense fallback={<Skeleton label="Opening notes" />}>
                    <NotesScreen />
                  </Suspense>
                }
              />
              <Route
                path="/search"
                element={
                  <Suspense fallback={<Skeleton label="Opening search" />}>
                    <NotesScreen
                      searchOnly
                      searchResults={(query) => (
                        <Suspense
                          fallback={<Skeleton label="Searching Library" />}
                        >
                          <LibrarySearchResults query={query} />
                          <PlanningSearchResults query={query} />
                          <ReviewSearchResults query={query} />
                        </Suspense>
                      )}
                    />
                  </Suspense>
                }
              />
              <Route
                path="/library"
                element={
                  <Suspense fallback={<Skeleton label="Opening Library" />}>
                    <LibraryScreen />
                  </Suspense>
                }
              />
              <Route
                path="/library/:itemId"
                element={
                  <Suspense fallback={<Skeleton label="Opening PDF" />}>
                    <ReaderScreen />
                  </Suspense>
                }
              />
              <Route
                path="/goals/:goalId?"
                element={
                  <Suspense fallback={<Skeleton label="Opening goals" />}>
                    <GoalsScreen />
                  </Suspense>
                }
              />
              <Route
                path="/sheets/all"
                element={
                  <Suspense fallback={<Skeleton label="Opening sheets" />}>
                    <SheetsList />
                  </Suspense>
                }
              />
              <Route
                path="/sheets/:sheetId"
                element={
                  <Suspense fallback={<Skeleton label="Opening spreadsheet" />}>
                    <SheetScreen />
                  </Suspense>
                }
              />
              <Route
                path="/habits/:habitId?"
                element={
                  <Suspense fallback={<Skeleton label="Opening habits" />}>
                    <HabitsScreen />
                  </Suspense>
                }
              />
              <Route
                path="/calendar"
                element={
                  <Suspense fallback={<Skeleton label="Opening Calendar" />}>
                    <CalendarScreen />
                  </Suspense>
                }
              />
              <Route
                path="/review/:weekStart?"
                element={
                  <Suspense
                    fallback={<Skeleton label="Opening Weekly Review" />}
                  >
                    <ReviewScreen />
                  </Suspense>
                }
              />
              <Route path="/settings" element={<SettingsScreen />} />
              <Route
                path="/settings/backup"
                element={
                  <Suspense fallback={<Skeleton label="Opening Backup" />}>
                    <BackupScreen />
                  </Suspense>
                }
              />
              <Route
                path="/coach"
                element={
                  <Suspense
                    fallback={<Skeleton label="Opening Growth Coach" />}
                  >
                    <CoachScreen />
                  </Suspense>
                }
              />
              <Route
                path="/settings/coach"
                element={
                  <Suspense
                    fallback={<Skeleton label="Opening Coach settings" />}
                  >
                    <CoachSettingsScreen />
                  </Suspense>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </div>
        <PwaUpdates />
      </ToastProvider>
    </HashRouter>
  );
}
