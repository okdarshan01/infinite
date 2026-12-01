import { database } from '../../db/instance';
import type { WorkspaceDatabase } from '../../db/database';
import type { Spreadsheet } from '../../db/models';
import { withWorkspaceLock } from '../../db/workspace-lock';
import {
  changeAxis,
  checkSize,
  maxCellLength,
  newColumn,
  sheetTitle,
  SheetConflict,
  SheetError,
  updateCells,
} from './sheet-domain';
import type { SheetDocument, SheetRows } from './sheet-domain';

export function changedRows(before: SheetRows, after: SheetRows) {
  if (before === after) return [];
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (row) => before.get(row) !== after.get(row),
  );
}

export class SheetRepository {
  constructor(private readonly db: WorkspaceDatabase) {}

  list(workspaceId: string) {
    return this.db.spreadsheets
      .where('[workspaceId+updatedAt]')
      .between([workspaceId, ''], [workspaceId, '\uffff'], true, true)
      .reverse()
      .toArray();
  }

  get(workspaceId: string, sheetId: string) {
    return this.db.spreadsheets.get([workspaceId, sheetId]);
  }

  async read(
    workspaceId: string,
    sheetId: string,
  ): Promise<SheetDocument | undefined> {
    return this.db.transaction(
      'r',
      [this.db.spreadsheets, this.db.spreadsheetRows],
      async () => {
        const sheet = await this.get(workspaceId, sheetId);
        if (!sheet) return;
        const rows = await this.db.spreadsheetRows
          .where('[workspaceId+sheetId]')
          .equals([workspaceId, sheetId])
          .toArray();
        return {
          sheet,
          rows: new Map(rows.map(({ row, cells }) => [row, cells])),
        };
      },
    );
  }

  create(workspaceId: string, title: string, initial?: SheetDocument) {
    const doc = initial ?? blankSheet(workspaceId, title);
    const stamp = new Date().toISOString();
    const sheet = {
      ...doc.sheet,
      title: sheetTitle(title),
      workspaceId,
      sheetId: crypto.randomUUID(),
      createdAt: stamp,
      updatedAt: stamp,
      revision: 0,
      archived: false,
      trashedAt: null,
    };
    return this.write(workspaceId, async () => {
      checkSize(sheet.rowCount, sheet.columns.length);
      await this.db.spreadsheets.add(sheet);
      await this.writeRows(sheet, doc.rows, [...doc.rows.keys()]);
      return sheet;
    });
  }

  async duplicate(workspaceId: string, sheetId: string) {
    const original = await this.read(workspaceId, sheetId);
    if (!original) throw new SheetError('This sheet is no longer available.');
    return this.create(
      workspaceId,
      original.sheet.title.slice(0, 115) + ' copy',
      original,
    );
  }

  rename(workspaceId: string, sheetId: string, title: string) {
    return this.setState(workspaceId, sheetId, { title: sheetTitle(title) });
  }

  setState(
    workspaceId: string,
    sheetId: string,
    state: Partial<Pick<Spreadsheet, 'archived' | 'trashedAt' | 'title'>>,
  ) {
    return this.write(workspaceId, async () => {
      const saved = await this.get(workspaceId, sheetId);
      if (!saved) throw new SheetError('This sheet is no longer available.');
      const sheet = this.revise({ ...saved, ...state });
      await this.db.spreadsheets.put(sheet);
      return sheet;
    });
  }

  trash(workspaceId: string, sheetId: string) {
    return this.setState(workspaceId, sheetId, {
      trashedAt: new Date().toISOString(),
    });
  }

  restore(workspaceId: string, sheetId: string) {
    return this.setState(workspaceId, sheetId, { trashedAt: null });
  }

  deletePermanently(workspaceId: string, sheetId: string) {
    return this.write(workspaceId, async () => {
      const saved = await this.get(workspaceId, sheetId);
      if (!saved?.trashedAt)
        throw new SheetError('Move this sheet to Trash before deleting it.');
      await this.db.spreadsheetRows
        .where('[workspaceId+sheetId]')
        .equals([workspaceId, sheetId])
        .delete();
      await this.db.spreadsheets.delete([workspaceId, sheetId]);
    });
  }

  save(before: SheetDocument, after: SheetDocument): Promise<SheetDocument> {
    return this.write<SheetDocument>(before.sheet.workspaceId, async () => {
      const current = await this.get(
        before.sheet.workspaceId,
        before.sheet.sheetId,
      );
      if (
        !current ||
        current.trashedAt ||
        current.revision !== before.sheet.revision
      ) {
        throw new SheetConflict(
          'This sheet changed in another tab. Your edits are still here.',
        );
      }
      return this.persist(before, after);
    });
  }

  updateCellsBatch(
    workspaceId: string,
    sheetId: string,
    edits: Parameters<typeof updateCells>[1],
  ) {
    return this.mutate(workspaceId, sheetId, (doc) => updateCells(doc, edits));
  }

  changeAxis(
    workspaceId: string,
    sheetId: string,
    ...change: Parameters<typeof changeAxis> extends [
      SheetDocument,
      ...infer Rest,
    ]
      ? Rest
      : never
  ) {
    return this.mutate(workspaceId, sheetId, (doc) =>
      changeAxis(doc, ...change),
    );
  }

  private mutate(
    workspaceId: string,
    sheetId: string,
    change: (doc: SheetDocument) => SheetDocument,
  ) {
    return this.write(workspaceId, async () => {
      const before = await this.read(workspaceId, sheetId);
      if (!before || before.sheet.trashedAt)
        throw new SheetError('This sheet is no longer available.');
      return this.persist(before, change(before));
    });
  }

  private async persist(before: SheetDocument, after: SheetDocument) {
    checkSize(after.sheet.rowCount, after.sheet.columns.length);
    const sheet = this.revise({
      ...after.sheet,
      revision: before.sheet.revision,
    });
    await this.writeRows(
      sheet,
      after.rows,
      changedRows(before.rows, after.rows),
    );
    await this.db.spreadsheets.put(sheet);
    return { sheet, rows: after.rows };
  }

  private revise(sheet: Spreadsheet) {
    return {
      ...sheet,
      updatedAt: new Date().toISOString(),
      revision: sheet.revision + 1,
    };
  }

  private async writeRows(
    { workspaceId, sheetId, rowCount, columns }: Spreadsheet,
    rows: SheetRows,
    changes: number[],
  ) {
    const puts = [];
    const deletes: [string, string, number][] = [];
    const columnIds = new Set(columns.map(({ id }) => id));
    for (const row of changes) {
      const cells = rows.get(row);
      if (!cells) {
        deletes.push([workspaceId, sheetId, row]);
        continue;
      }
      if (
        !Number.isInteger(row) ||
        row < 0 ||
        row >= rowCount ||
        Object.entries(cells).some(
          ([id, cell]) => !columnIds.has(id) || cell.raw.length > maxCellLength,
        )
      ) {
        throw new SheetError(
          'A cell is outside the worksheet or exceeds 20,000 characters.',
        );
      }
      puts.push({ workspaceId, sheetId, row, cells });
    }
    if (puts.length) await this.db.spreadsheetRows.bulkPut(puts);
    if (deletes.length) await this.db.spreadsheetRows.bulkDelete(deletes);
  }

  private async write<T>(
    workspaceId: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const { deviceMeta, workspaceGenerations, spreadsheets, spreadsheetRows } =
      this.db;
    return await withWorkspaceLock<T>(() =>
      this.db.transaction<T>(
        'rw',
        [deviceMeta, workspaceGenerations, spreadsheets, spreadsheetRows],
        async () => {
          const active = await deviceMeta.get('device');
          const generation = await workspaceGenerations.get(workspaceId);
          if (
            active?.activeWorkspaceId !== workspaceId ||
            generation?.state !== 'active'
          )
            throw new SheetConflict(
              'Your workspace changed. Reopen it before saving.',
            );
          const result = await action();
          await workspaceGenerations.update(workspaceId, {
            revision: generation.revision + 1,
          });
          return result;
        },
      ),
    );
  }
}

export function blankSheet(
  workspaceId: string,
  title: string,
  rowCount = 30,
  columnCount = 6,
): SheetDocument {
  checkSize(rowCount, columnCount);
  return {
    sheet: {
      workspaceId,
      sheetId: '',
      title,
      description: '',
      tagIds: [],
      rowCount,
      columns: Array.from({ length: columnCount }, (_, index) =>
        newColumn(index),
      ),
      createdAt: '',
      updatedAt: '',
      revision: 0,
      frozen: false,
      archived: false,
      trashedAt: null,
    },
    rows: new Map(),
  };
}

export const sheetRepository = new SheetRepository(database);
