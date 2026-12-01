import type { Spreadsheet } from '../../db/models';

export function sheetSummary(
  sheets: readonly Pick<Spreadsheet, 'title' | 'trashedAt' | 'archived'>[],
) {
  const titles = sheets
    .filter((sheet) => !sheet.trashedAt && !sheet.archived)
    .map((sheet) => sheet.title);
  return { count: titles.length, titles };
}
