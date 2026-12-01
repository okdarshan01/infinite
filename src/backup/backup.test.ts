// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceDatabase } from '../db/database';
import { SettingsRepository } from '../db/settings-repository';
import {
  backupDate,
  backupWorkspace,
} from '../../tests/fixtures/backup-workspace';
import {
  editManifest,
  makeZip,
  replaceJson,
  zipParts,
} from '../../tests/fixtures/backup-zip';
import { exportArchive, readManifest, verifyArchive } from './archive';
import { activeVersion, readSnapshot, tables } from './records';
import {
  cleanAbandonedBackups,
  createBackup,
  eraseWorkspace,
  replaceWorkspace,
} from './operations';
import { projectAreas, validateAreas } from './validation';
import { sections } from './limits';
import { hashPdf } from '../features/library/pdf-file';

const options = { pdfs: true, coach: true };
const noProgress = () => {};
const signal = () => new AbortController().signal;
const pdfReader = async () => 3;
const databases: WorkspaceDatabase[] = [];

async function database() {
  const db = new WorkspaceDatabase('backup-test-' + crypto.randomUUID());
  databases.push(db);
  await db.open();
  return db;
}

async function seed(db: WorkspaceDatabase) {
  const workspaceId = (await activeVersion(db)).workspaceId;
  const snapshot = await backupWorkspace(workspaceId);
  for (const table of tables)
    await db.table(table).bulkPut(snapshot.rows[table]);
  await db.pdfBlobs.bulkPut(snapshot.blobs);
  return snapshot;
}

async function archive() {
  const snapshot = await backupWorkspace('old-device');
  return (await exportArchive(snapshot, options, signal(), noProgress))!;
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});

describe('portable archive', () => {
  it('covers every payload with a digest and preserves every table, reference, and binary on round trip', async () => {
    const db = await database();
    const initial = await seed(db);
    const key = 'fixture-only-key-never-portable-07429';
    await db.deviceSettings.update('device', {
      theme: 'dark',
      allowedContext: ['notes'],
      provider: {
        origin: 'https://example.test',
        path: '/private',
        model: key,
      },
      coachNoticeAccepted: true,
    });
    await db.reviewCheckpoints.add({
      workspaceId: initial.rows.notes[0].workspaceId,
      weekStart: '2026-11-30',
      reviewId: 'week',
      revision: 1,
      answers: {
        wins: key,
        challenges: '',
        learned: '',
        intention: '',
        focusGoalIds: [],
      },
    });
    let file: Blob | undefined;
    expect(
      await createBackup(db, options, signal(), noProgress, async (blob) => {
        file = blob;
      }),
    ).toBe(true);
    expect(
      (await new SettingsRepository(db).read()).device.lastBackupAt,
    ).toBeTruthy();
    expect(await file!.text()).not.toContain(key);
    const parts = await zipParts(file!);
    const manifest = readManifest(
      JSON.parse(await parts.get('manifest.json')!.text()),
    );
    expect(manifest.sections).toMatchObject({
      notes: 1,
      library: 1,
      coach: 1,
      habits: 1,
      links: 3,
    });
    expect(Object.keys(manifest.entries)).toHaveLength(parts.size - 1);
    for (const [path, check] of Object.entries(manifest.entries)) {
      const part = parts.get(path)!;
      expect(part.size).toBe(check.bytes);
      expect(await hashPdf(await part.arrayBuffer())).toBe(check.sha256);
    }

    await eraseWorkspace(db, await activeVersion(db), signal(), async () => {});
    const verified = await verifyArchive(
      file!,
      signal(),
      noProgress,
      pdfReader,
    );
    const current = await activeVersion(db);
    await replaceWorkspace(db, verified, current, signal(), noProgress);
    await verified.close();
    const next = await readSnapshot(db, options);
    expect(next.generation.workspaceId).not.toBe(current.workspaceId);
    for (const table of tables) {
      const adjusted = initial.rows[table].map((row) => ({
        ...row,
        workspaceId: next.generation.workspaceId,
      }));
      expect(JSON.parse(JSON.stringify(next.rows[table]))).toEqual(
        JSON.parse(JSON.stringify(adjusted)),
      );
    }
    expect(await hashPdf(await next.blobs[0].blob.arrayBuffer())).toEqual(
      await hashPdf(await initial.blobs[0].blob.arrayBuffer()),
    );
    expect(
      await hashPdf(
        await next.rows.libraryItems[0].coverThumbnail!.arrayBuffer(),
      ),
    ).toEqual(
      await hashPdf(
        await initial.rows.libraryItems[0].coverThumbnail!.arrayBuffer(),
      ),
    );
    expect(next.device).toEqual({
      id: 'device',
      theme: 'system',
      allowedContext: [],
      provider: undefined,
      coachNoticeAccepted: false,
    });
    expect(await db.reviewCheckpoints.count()).toBe(0);
  });

  it('validates the shape of each area and names a section above its byte limit', async () => {
    const snapshot = await backupWorkspace('area-test');
    const areas = projectAreas(snapshot.rows);
    for (const section of sections) {
      expect(areas[section].length).toBeGreaterThan(0);
      expect(() => validateAreas({ ...areas, [section]: [true] })).toThrow(
        section + '.json',
      );
    }
    snapshot.rows.notes[0].bodyJson = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'a'.repeat(12 * 1024 ** 2) }],
        },
      ],
    };
    await expect(
      exportArchive(snapshot, options, signal(), noProgress),
    ).rejects.toThrow(/notes.json is too large/i);
  });

  it('omits the chosen areas and keeps notes readable without their PDFs', async () => {
    const db = await database();
    await seed(db);
    const compact = { pdfs: false, coach: false };
    const snapshot = await readSnapshot(db, compact);
    const file = await exportArchive(snapshot, compact, signal(), noProgress);
    const verified = await verifyArchive(
      file!,
      signal(),
      noProgress,
      pdfReader,
    );
    expect(verified.manifest.sections.coach).toBeUndefined();
    expect(verified.rows.libraryItems).toEqual([]);
    expect(verified.rows.highlights).toEqual([]);
    expect(verified.rows.notes[0]).toMatchObject({
      plainText: 'Sample passageGuide · p. 1',
      source: { pdfTitle: 'Synthetic field guide' },
    });
    expect(verified.rows.notes[0].source?.itemId).toBeUndefined();
    await verified.close();
  });

  it('gives specific errors for hostile paths, compression, bad checksums and future versions', async () => {
    const file = await archive();
    const parts = await zipParts(file);
    parts.set('../outside.json', new Blob(['[]']));
    await expect(
      verifyArchive(await makeZip(parts), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/file path/i);
    parts.delete('../outside.json');
    parts.set('notes.json', new Blob(['a'.repeat(2_000_000)]));
    await expect(
      verifyArchive(await makeZip(parts, 6), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/compression/i);
    parts.set('notes.json', new Blob(['[]']));
    await expect(
      verifyArchive(await makeZip(parts), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/notes.json failed its check/i);
    await editManifest(parts, (manifest) => {
      manifest.schemaVersion = 999;
    });
    await expect(
      verifyArchive(await makeZip(parts), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/update the app/i);
    await expect(
      verifyArchive(file.slice(0, -100), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/damaged or incomplete/i);
    await expect(
      verifyArchive(
        new Blob(['ordinary text']),
        signal(),
        noProgress,
        pdfReader,
      ),
    ).rejects.toThrow(/not a Liminal backup/i);
  });

  it('uses the existing migration for old review and sheet records', async () => {
    const parts = await zipParts(await archive());
    const old = [
      {
        weekStart: '2026-11-30',
        savedAt: backupDate,
        reflection: 'Older reflection',
        nextAction: 'Read',
      },
    ];
    await replaceJson(parts, 'weekly-reviews.json', old);
    parts.delete('spreadsheets.json');
    parts.delete('spreadsheet-rows.json');
    await editManifest(parts, (manifest) => {
      manifest.schemaVersion = 6;
      for (const name of ['spreadsheets', 'spreadsheet-rows'] as const) {
        delete manifest.sections[name];
        delete manifest.entries[name + '.json'];
      }
    });
    const verified = await verifyArchive(
      await makeZip(parts),
      signal(),
      noProgress,
      pdfReader,
    );
    expect(verified.rows.spreadsheets).toEqual([]);
    expect(verified.rows.spreadsheetRows).toEqual([]);
    expect(verified.rows.weeklyReviews[0]).toMatchObject({
      wins: 'Older reflection',
      intention: 'Read',
      status: 'draft',
      reviewId: 'review-2026-11-30',
    });
    await verified.close();
  });

  it('restores Part 1 spreadsheet entries as text and preserves formula mode in newer archives', async () => {
    const file = await archive();
    const parts = await zipParts(file);
    const current = await verifyArchive(file, signal(), noProgress, pdfReader);
    const rows = current.rows.spreadsheetRows;
    const field = Object.keys(rows[0].cells)[0];
    expect(rows[0].cells[field].raw).toMatch(/^=/);
    expect(rows[0].cells[field].literal).toBeUndefined();
    await current.close();

    await editManifest(parts, (manifest) => {
      manifest.schemaVersion = 8;
    });
    const old = await verifyArchive(
      await makeZip(parts),
      signal(),
      noProgress,
      pdfReader,
    );
    expect(old.rows.spreadsheetRows[0].cells[field]).toEqual({
      ...rows[0].cells[field],
      literal: true,
    });
    const db = await database();
    const prior = await activeVersion(db);
    await replaceWorkspace(db, old, prior, signal(), noProgress);
    const next = await readSnapshot(db, options);
    expect(next.rows.spreadsheetRows[0].cells[field].literal).toBe(true);
    await old.close();
  });

  it('rejects inconsistent references after the complete checksums pass', async () => {
    const parts = await zipParts(await archive());
    const folders = JSON.parse(await parts.get('folders.json')!.text()) as {
      parentId: string;
    }[];
    folders[0].parentId = 'course';
    await replaceJson(parts, 'folders.json', folders);
    await expect(
      verifyArchive(await makeZip(parts), signal(), noProgress, pdfReader),
    ).rejects.toThrow(/folder has an invalid parent/i);
  });
});

describe('transactional replacement', () => {
  it.each([
    'staged-records',
    'staged-file',
    'before-commit',
    'inside-commit',
  ] as const)(
    'preserves the exact old workspace on failure at %s',
    async (stop) => {
      const db = await database();
      await seed(db);
      const previous = await activeVersion(db);
      const verified = await verifyArchive(
        await archive(),
        signal(),
        noProgress,
        pdfReader,
      );
      const failed = new DOMException(
        'Injected quota failure',
        'QuotaExceededError',
      );
      await expect(
        replaceWorkspace(
          db,
          verified,
          previous,
          signal(),
          noProgress,
          (point) => {
            if (point === stop) throw failed;
          },
        ),
      ).rejects.toThrow('Injected quota failure');
      expect(await activeVersion(db)).toEqual(previous);
      expect(await db.workspaceGenerations.count()).toBe(1);
      for (const table of tables) {
        expect(
          (await db.table(table).toArray()).map((row) => row.workspaceId),
        ).toEqual([previous.workspaceId]);
      }
      await verified.close();
    },
  );

  it('rejects a stale confirmation and cleans abandoned rows after restart', async () => {
    const db = await database();
    await seed(db);
    const previous = await activeVersion(db);
    await db.workspaceGenerations.update(previous.workspaceId, {
      revision: previous.revision + 1,
    });
    const verified = await verifyArchive(
      await archive(),
      signal(),
      noProgress,
      pdfReader,
    );
    await expect(
      replaceWorkspace(db, verified, previous, signal(), noProgress),
    ).rejects.toThrow(/changed after the preview/i);
    await verified.close();
    await db.workspaceGenerations.add({
      ...previous,
      workspaceId: 'abandoned',
      state: 'staging',
    });
    await db.notes.add({
      ...(await db.notes.toArray())[0],
      workspaceId: 'abandoned',
    });
    await cleanAbandonedBackups(db);
    expect(await db.workspaceGenerations.count()).toBe(1);
    expect(await db.notes.count()).toBe(1);
  });

  it('keeps settings reads paused until a physical erase has created the fresh database', async () => {
    const db = await database();
    await seed(db);
    const previous = await activeVersion(db);
    let deleting!: () => void;
    let finish!: () => void;
    const deletingNow = new Promise<void>((resolve) => {
      deleting = resolve;
    });
    const beforeRestart = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const erasing = eraseWorkspace(db, previous, signal(), async () => {
      deleting();
      await beforeRestart;
    });
    await deletingNow;
    const observed = vi.fn();
    const settings = new SettingsRepository(db).read().then(observed);
    await Promise.resolve();
    expect(observed).not.toHaveBeenCalled();
    finish();
    await erasing;
    await settings;
    expect(observed).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace: expect.objectContaining({ onboarded: false }),
      }),
    );
    expect((await activeVersion(db)).workspaceId).not.toBe(
      previous.workspaceId,
    );
    expect(await db.notes.count()).toBe(0);
  });

  it('keeps backup bookkeeping and the workspace unchanged on cancellation', async () => {
    const db = await database();
    await seed(db);
    const previous = await activeVersion(db);
    const controller = new AbortController();
    const finish = vi.fn();
    await expect(
      createBackup(
        db,
        options,
        controller.signal,
        (_, count) => {
          if (count === 2) controller.abort();
        },
        finish,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(finish).not.toHaveBeenCalled();
    expect(await activeVersion(db)).toEqual(previous);
    expect(
      (await db.deviceSettings.get('device'))?.lastBackupAt,
    ).toBeUndefined();
  });
});
