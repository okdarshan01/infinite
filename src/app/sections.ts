import { matchPath } from 'react-router';
import type { IconName } from '../shared/ui/icons';

export interface Section {
  path: string;
  label: string;
  icon: IconName;
  title: string;
  description: string;
}

export const workspaceSections = [
  {
    path: '/notes',
    label: 'Notes',
    icon: 'notes',
    title: 'A place for your notes',
    description:
      'In a later milestone, you’ll be able to collect ideas from your reading and connect them to a goal.',
  },
  {
    path: '/habits',
    label: 'Habits',
    icon: 'sheets',
    title: 'Make practice visible',
    description: 'Check in on the practices that support your learning.',
  },
  {
    path: '/sheets/all',
    label: 'Sheets',
    icon: 'sheets',
    title: 'Your spreadsheets',
    description: 'Organize what you learn in a flexible grid.',
  },
  {
    path: '/library',
    label: 'Library',
    icon: 'library',
    title: 'Make room for what you read',
    description:
      'Read your local PDFs and turn a passage worth keeping into a note.',
  },
  {
    path: '/goals',
    label: 'Goals',
    icon: 'goals',
    title: 'Give your learning a direction',
    description:
      'Set a target and bring related notes, reading, and habits together.',
  },
  {
    path: '/calendar',
    label: 'Calendar',
    icon: 'calendar',
    title: 'See the week ahead',
    description: 'See study entries, goals, and habits by week.',
  },
  {
    path: '/review',
    label: 'Weekly Review',
    icon: 'review',
    title: 'Pause and reflect',
    description:
      'Reflect on what you learned this week and choose a next step.',
  },
  {
    path: '/coach',
    label: 'Growth Coach',
    icon: 'coach',
    title: 'Find a next step',
    description:
      'Reflect on what you’re learning and choose a manageable next step.',
  },
] satisfies Section[];

export const settingsSection = {
  path: '/settings',
  label: 'Settings',
  icon: 'settings',
} as const;

export const searchSection = {
  path: '/search',
  label: 'Search',
  icon: 'search',
  title: 'Find what you’ve saved',
  description: 'Find saved notes and PDFs in your workspace.',
} satisfies Section;

export const navigationCommands = [
  ...workspaceSections,
  searchSection,
  settingsSection,
];

export const detailRoutes = [
  {
    path: '/sheets/:sheetId',
    label: 'Sheet',
    list: '/sheets/all',
    icon: 'sheets',
  },
  { path: '/habits/:habitId', label: 'Habit', list: '/habits', icon: 'sheets' },
  { path: '/notes/:noteId', label: 'Note', list: '/notes', icon: 'notes' },
  { path: '/library/:itemId', label: 'PDF', list: '/library', icon: 'library' },
  { path: '/goals/:goalId', label: 'Goal', list: '/goals', icon: 'goals' },
  {
    path: '/review/:weekStart',
    label: 'Weekly Review',
    list: '/review',
    icon: 'review',
  },
] as const;

export function getRouteLabel(pathname: string): string {
  if (matchPath('/sheets/all', pathname)) return 'Sheets';
  const detail = detailRoutes.find(({ path }) => matchPath(path, pathname));
  if (detail) return detail.label;
  const normalized = pathname.toLowerCase().replace(/\/+$/, '');
  if (normalized === '/settings/backup') return 'Backup';
  if (normalized === '/settings/coach') return 'Coach settings';
  return (
    navigationCommands.find(({ path }) => path === normalized)?.label ??
    'Page not found'
  );
}

export function isWorkspaceRoute(pathname: string): boolean {
  return getRouteLabel(pathname) !== 'Page not found';
}
