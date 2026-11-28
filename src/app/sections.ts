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
    path: '/sheets',
    label: 'Sheets',
    icon: 'sheets',
    title: 'Make practice visible',
    description:
      'Habit tables and daily check-ins are coming in a later milestone. You’ll be able to see how practice adds up over time.',
  },
  {
    path: '/library',
    label: 'Library',
    icon: 'library',
    title: 'Make room for what you read',
    description:
      'In a later milestone, you’ll be able to open your PDFs here and turn a passage worth keeping into a note.',
  },
  {
    path: '/goals',
    label: 'Goals',
    icon: 'goals',
    title: 'Give your learning a direction',
    description:
      'Goal setting is coming in a later milestone. Bring your notes and the habits that support them together in one place.',
  },
  {
    path: '/calendar',
    label: 'Calendar',
    icon: 'calendar',
    title: 'See the week ahead',
    description:
      'A weekly calendar is coming in a later milestone. It will bring your deadlines and daily habits into view.',
  },
  {
    path: '/review',
    label: 'Weekly Review',
    icon: 'review',
    title: 'Pause and reflect',
    description:
      'In a later milestone, you’ll be able to revisit what you learned this week and choose one next action.',
  },
  {
    path: '/coach',
    label: 'Growth Coach',
    icon: 'coach',
    title: 'Find a next step',
    description:
      'Learning prompts and space to think through a study goal are coming in a later milestone.',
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
  description:
    'Workspace search is coming in a later milestone. Use the command palette to move between sections now.',
} satisfies Section;

export const navigationCommands = [
  ...workspaceSections,
  searchSection,
  settingsSection,
];

export const detailRoutes = [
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
