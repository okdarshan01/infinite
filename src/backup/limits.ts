const mib = 1024 ** 2;

export const limits = {
  pdf: 50 * mib,
  cover: 2 * mib,
  area: 12 * mib,
  json: 16 * mib,
  total: 512 * mib,
  download: 128 * mib,
  manifest: 2 * mib,
  entries: 4096,
  records: 100_000,
  ratio: 200,
} as const;

export const sections = [
  'notes',
  'folders',
  'tags',
  'sheets',
  'spreadsheets',
  'spreadsheet-rows',
  'habits',
  'habit-logs',
  'library',
  'highlights',
  'goals',
  'milestones',
  'calendar',
  'links',
  'weekly-reviews',
  'settings',
  'coach',
] as const;
export type Section = (typeof sections)[number];

export const safeId = /^[a-z0-9_-]{1,100}$/i;
