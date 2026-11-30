import { lazy, Suspense } from 'react';
import { HashRouter, Link, Navigate, Route, Routes } from 'react-router';
import {
  BackupScreen,
  SettingsScreen,
} from '../features/settings/settings-screen';
import { Icon } from '../shared/ui/icons';
import { Card, EmptyState, Skeleton } from '../shared/ui/surfaces';
import { ToastProvider } from '../shared/ui/toast';
import { Onboarding } from './onboarding';
import { PwaUpdates } from './pwa-updates';
import { useSettings } from './settings-context';
import { Shell } from './shell';

const LibraryScreen = lazy(() => import('../features/library/library-screen'));
const ReaderScreen = lazy(() => import('../features/library/reader-screen'));
const LibrarySearchResults = lazy(
  () => import('../features/library/library-search'),
);

const GoalsScreen = lazy(() => import('../features/goals/goals-screen'));
const HabitsScreen = lazy(() => import('../features/sheets/habits-screen'));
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

function Start() {
  const { workspace } = useSettings();
  return (
    <Navigate replace to={workspace.onboarded ? '/notes' : '/onboarding'} />
  );
}

export function AppRoutes() {
  return (
    <HashRouter>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Start />} />
          <Route path="/onboarding" element={<Onboarding />} />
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
              path="/sheets/:habitId?"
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
                <Suspense fallback={<Skeleton label="Opening Weekly Review" />}>
                  <ReviewScreen />
                </Suspense>
              }
            />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/settings/backup" element={<BackupScreen />} />
            <Route
              path="/coach"
              element={
                <Suspense fallback={<Skeleton label="Opening Growth Coach" />}>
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
        <PwaUpdates />
      </ToastProvider>
    </HashRouter>
  );
}
