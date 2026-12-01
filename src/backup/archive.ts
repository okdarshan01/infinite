import packageInfo from '../../package.json' with { type: 'json' };
import {
  BlobReader,
  ERR_UNSAFE_FILENAME,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js/index-native.js';
import type { FileEntry } from '@zip.js/zip.js/index-native.js';
import { databaseSchemaVersion } from '../db/database';
import { hashPdf, validatePdf } from '../features/library/pdf-file';
import { limits, safeId, sections } from './limits';
import type { Section } from './limits';
import { BackupError, pdfEntry } from './records';
import type { BackupOptions, WorkspaceRows } from './records';
import {
  integer,
  object,
  projectAreas,
  stamp,
  unpackAreas,
  upgradeAreas,
} from './validation';
import type { Areas } from './validation';

const zipOptions = { useWebWorkers: false };
const formatVersion = 1;
const mime = 'application/zip';
const sha = /^[a-f0-9]{64}$/;
const assetPath = /^files\/([a-z0-9_-]{1,100})\.(pdf|webp)$/i;
export type Progress = (
  message: string,
  completed: number,
  total: number,
) => void;

export interface EntryCheck {
  bytes: number;
  sha256: string;
}
export interface Manifest {
  format: 'liminal-backup';
  formatVersion: number;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  includes: BackupOptions;
  sections: Partial<Record<Section, number>>;
  entries: Record<string, EntryCheck>;
}

export interface VerifiedBackup {
  manifest: Manifest;
  rows: WorkspaceRows;
  readAsset: (path: string, signal: AbortSignal) => Promise<Blob>;
  close: () => Promise<void>;
}

type Snapshot = Parameters<typeof exportArchive>[0];

function areaName(path: string) {
  return sections.find((section) => path === section + '.json');
}

function bound(path: string) {
  if (path === 'manifest.json') return limits.manifest;
  if (areaName(path)) return limits.area;
  const asset = assetPath.exec(path);
  if (asset) return asset[2] === 'pdf' ? limits.pdf : limits.cover;
  throw new BackupError('The archive contains an unexpected file path.');
}

function limitError(path: string) {
  return new BackupError(path + ' is too large for this version of Liminal.');
}

function collect(max: number, failure: () => Error) {
  let length = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      length += chunk.byteLength;
      if (length > max) throw failure();
      chunks.push(new Uint8Array(chunk));
    },
    abort() {
      chunks.length = 0;
    },
  });
  return {
    writable,
    blob(type: string) {
      return new Blob(chunks, { type });
    },
  };
}

function json(value: unknown) {
  return new Blob([JSON.stringify(value)], { type: 'application/json' });
}

async function jsonValue(blob: Blob, path: string): Promise<unknown> {
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        await blob.arrayBuffer(),
      ),
    );
  } catch {
    throw new BackupError(path + ' is not valid JSON.');
  }
}

export function snapshotSize(snapshot: Snapshot, options: BackupOptions) {
  const areas = projectAreas(snapshot.rows);
  return dataSize(snapshot, areas, options);
}

function dataSize(snapshot: Snapshot, areas: Areas, options: BackupOptions) {
  const names = sections.filter((s) => s !== 'coach' || options.coach);
  const jsonBytes = names.reduce((total, name) => {
    const size = json(areas[name]).size;
    if (size > limits.area) throw limitError(name + '.json');
    return total + size;
  }, 0);
  if (jsonBytes > limits.json)
    throw new BackupError(
      'The combined workspace records are larger than 16 MiB.',
    );
  return (
    jsonBytes +
    snapshot.blobs.reduce((total, blob) => total + blob.byteLength, 0) +
    snapshot.rows.libraryItems.reduce(
      (total, item) => total + (item.coverThumbnail?.size ?? 0),
      0,
    )
  );
}

export async function exportArchive(
  snapshot: { rows: WorkspaceRows; blobs: import('../db/models').PdfBlob[] },
  options: BackupOptions,
  signal: AbortSignal,
  progress: Progress,
  output?: WritableStream<Uint8Array>,
) {
  signal.throwIfAborted();
  const areas = projectAreas(snapshot.rows);
  const names = sections.filter((s) => s !== 'coach' || options.coach);
  const manifest: Manifest = {
    format: 'liminal-backup',
    formatVersion,
    appVersion: packageInfo.version,
    schemaVersion: databaseSchemaVersion,
    createdAt: new Date().toISOString(),
    includes: options,
    sections: {},
    entries: Object.create(null) as Manifest['entries'],
  };
  const byId = new Map(snapshot.blobs.map((row) => [row.blobId, row]));
  const expectedFiles =
    names.length +
    snapshot.rows.libraryItems.length +
    snapshot.rows.libraryItems.filter((item) => item.coverThumbnail).length +
    1;
  if (expectedFiles > limits.entries)
    throw new BackupError('There are too many files to include in one backup.');
  const size = dataSize(snapshot, areas, options);
  if (size > limits.total)
    throw new BackupError(
      'This workspace is too large to back up with its PDFs.',
    );
  if (!output && size > limits.download - limits.manifest)
    throw new BackupError(
      'This backup is too large for a normal download. Turn off Include PDF files and try again.',
    );
  const buffer = output
    ? undefined
    : collect(
        limits.download,
        () => new BackupError('This download is too large. Try without PDFs.'),
      );
  const writer = new ZipWriter(output ?? buffer!.writable, {
    ...zipOptions,
    level: 0,
  });
  let complete = 0;
  async function add(path: string, blob: Blob) {
    signal.throwIfAborted();
    if (blob.size > bound(path)) throw limitError(path);
    const sha256 = await hashPdf(await blob.arrayBuffer());
    signal.throwIfAborted();
    manifest.entries[path] = { bytes: blob.size, sha256 };
    await writer.add(path, new BlobReader(blob), { signal });
    progress('Writing your backup', ++complete, expectedFiles);
  }
  for (const area of names) {
    manifest.sections[area] = areas[area].length;
    await add(area + '.json', json(areas[area]));
  }
  for (const item of snapshot.rows.libraryItems) {
    if (!safeId.test(item.blobId))
      throw new BackupError('A Library file has an invalid identifier.');
    const stored = byId.get(item.blobId);
    if (!stored)
      throw new BackupError(
        'A Library original is missing. Check it in Library or back up without PDFs.',
      );
    await add('files/' + item.blobId + '.pdf', pdfEntry(stored));
    if (item.coverThumbnail)
      await add('files/' + item.blobId + '.webp', item.coverThumbnail);
  }
  signal.throwIfAborted();
  const manifestBlob = json(manifest);
  if (manifestBlob.size > limits.manifest) throw limitError('manifest.json');
  await writer.add('manifest.json', new BlobReader(manifestBlob), { signal });
  signal.throwIfAborted();
  await writer.close(undefined, { preventClose: !!output });
  progress('Backup ready', expectedFiles, expectedFiles);
  return buffer?.blob(mime);
}

export function readManifest(value: unknown): Manifest {
  try {
    const raw = object(value);
    if (raw.format !== 'liminal-backup')
      throw new BackupError('This file is not a Liminal backup.');
    const version = integer(raw.formatVersion, 1);
    const schema = integer(raw.schemaVersion, 1);
    if (version > formatVersion || schema > databaseSchemaVersion)
      throw new BackupError(
        'This backup was made by a newer version of Liminal. Update the app and try again.',
      );
    const includes = object(raw.includes);
    const counts = object(raw.sections);
    if (
      typeof includes.pdfs !== 'boolean' ||
      typeof includes.coach !== 'boolean' ||
      typeof raw.appVersion !== 'string' ||
      raw.appVersion.length > 80
    )
      throw new Error();
    for (const [section, count] of Object.entries(counts)) {
      if (!sections.some((key) => key === section)) throw new Error();
      integer(count, 0, limits.records);
    }
    const introduced: Partial<Record<Section, number>> = {
      folders: 2,
      tags: 2,
      milestones: 4,
      links: 4,
      spreadsheets: 8,
      'spreadsheet-rows': 8,
    };
    for (const section of sections) {
      if (
        !Object.hasOwn(counts, section) &&
        (section === 'coach'
          ? includes.coach
          : schema >= (introduced[section] ?? 1))
      )
        throw new Error();
    }
    if (
      (!includes.coach && Object.hasOwn(counts, 'coach')) ||
      (!includes.pdfs && (counts.library || counts.highlights))
    )
      throw new Error();
    const entries = Object.create(null) as Manifest['entries'];
    for (const [path, rawCheck] of Object.entries(object(raw.entries))) {
      if (path === 'manifest.json') throw new Error();
      const maximum = bound(path);
      const check = object(rawCheck);
      if (typeof check.sha256 !== 'string' || !sha.test(check.sha256))
        throw new Error();
      const bytes = integer(check.bytes);
      if (bytes > maximum) throw limitError(path);
      entries[path] = { bytes, sha256: check.sha256 };
    }
    return {
      format: 'liminal-backup',
      formatVersion: version,
      appVersion: raw.appVersion,
      schemaVersion: schema,
      createdAt: stamp(raw.createdAt),
      includes: { pdfs: includes.pdfs, coach: includes.coach },
      sections: counts as Manifest['sections'],
      entries,
    };
  } catch (error) {
    if (
      error instanceof BackupError &&
      error.message !== 'A record has an invalid field.'
    )
      throw error;
    throw new BackupError('The backup manifest is damaged or incomplete.');
  }
}

async function listArchive(reader: ZipReader<Blob>, signal: AbortSignal) {
  const result = new Map<string, FileEntry>();
  let expanded = 0;
  let jsonBytes = 0;
  for await (const entry of reader.getEntriesGenerator()) {
    signal.throwIfAborted();
    const path = entry.filename;
    const maximum = bound(path);
    if (
      entry.directory ||
      entry.symlink ||
      entry.encrypted ||
      (((entry.externalFileAttributes >>> 16) & 0o170000) !== 0 &&
        ((entry.externalFileAttributes >>> 16) & 0o170000) !== 0o100000)
    )
      throw new BackupError(
        'The backup contains an encrypted or unsupported entry.',
      );
    if (result.has(path))
      throw new BackupError('The backup contains a duplicate file.');
    if (result.size >= limits.entries)
      throw new BackupError('The backup contains too many files.');
    const bytes = integer(entry.uncompressedSize);
    const compressed = integer(entry.compressedSize);
    if (bytes > maximum) throw limitError(path);
    if (
      (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) ||
      bytes > Math.max(compressed, 1) * limits.ratio ||
      (entry.compressionMethod === 0 && compressed !== bytes)
    )
      throw new BackupError(
        'The backup uses an unsafe compression ratio or method.',
      );
    expanded += bytes;
    if (areaName(path)) jsonBytes += bytes;
    if (expanded > limits.total + limits.manifest || jsonBytes > limits.json)
      throw new BackupError('The backup is too large to open safely.');
    result.set(path, entry);
  }
  return result;
}

async function extract(
  entry: FileEntry,
  signal: AbortSignal,
  check?: EntryCheck,
): Promise<Blob> {
  const path = entry.filename;
  const maximum = bound(path);
  const type = path.endsWith('.pdf')
    ? 'application/pdf'
    : path.endsWith('.webp')
      ? 'image/webp'
      : 'application/json';
  const sink = collect(
    Math.min(maximum, check?.bytes ?? entry.uncompressedSize),
    () => limitError(path),
  );
  try {
    await entry.getData(sink.writable, { signal, checkSignature: true });
    signal.throwIfAborted();
    const blob = sink.blob(type);
    if (
      blob.size !== entry.uncompressedSize ||
      (check &&
        (blob.size !== check.bytes ||
          (await hashPdf(await blob.arrayBuffer())) !== check.sha256))
    )
      throw new Error();
    return blob;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof BackupError) throw error;
    throw new BackupError(
      'The backup is damaged. ' + path + ' failed its check.',
    );
  }
}

async function validCover(blob: Blob) {
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (
    String.fromCharCode(...header.slice(0, 4)) !== 'RIFF' ||
    String.fromCharCode(...header.slice(8, 12)) !== 'WEBP'
  )
    throw new BackupError('A cover image has an unsupported file type.');
}

export async function verifyArchive(
  file: Blob,
  signal: AbortSignal,
  progress: Progress,
  openPdf: (blob: Blob, signal: AbortSignal) => Promise<number>,
): Promise<VerifiedBackup> {
  const prefix = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (prefix.join(',') !== '80,75,3,4')
    throw new BackupError('This file is not a Liminal backup.');
  if (file.size > limits.total + limits.manifest + 1024 ** 2)
    throw new BackupError('The backup is too large to open safely.');
  const reader = new ZipReader(new BlobReader(file), zipOptions);
  try {
    const entries = await listArchive(reader, signal);
    const header = entries.get('manifest.json');
    if (!header)
      throw new BackupError(
        'This file is not a Liminal backup. Its manifest is missing.',
      );
    const manifest = readManifest(
      await jsonValue(await extract(header, signal), 'manifest.json'),
    );
    const expected = new Set(Object.keys(manifest.entries));
    if (
      entries.size !== expected.size + 1 ||
      [...expected].some((path) => !entries.has(path))
    )
      throw new BackupError(
        'The backup is damaged. Its file list does not match the manifest.',
      );
    let checked = 1;
    async function readAsset(path: string, operation: AbortSignal) {
      const entry = entries.get(path);
      const check = manifest.entries[path];
      if (!entry || !check)
        throw new BackupError('A file listed in the backup is missing.');
      return extract(entry, operation, check);
    }
    const areas = Object.fromEntries(
      sections.map((name) => [name, []]),
    ) as unknown as Areas;
    for (const name of sections) {
      const count = manifest.sections[name];
      if (count === undefined) continue;
      const path = name + '.json';
      const part = await jsonValue(await readAsset(path, signal), path);
      if (!Array.isArray(part) || part.length !== count)
        throw new BackupError(
          path + ' does not match its declared record count.',
        );
      try {
        areas[name] = part.map(object);
      } catch {
        throw new BackupError(
          path + ' contains a record Liminal couldn’t read.',
        );
      }
      expected.delete(path);
      progress('Checking backup files', ++checked, entries.size);
    }
    const rows = unpackAreas(await upgradeAreas(areas, manifest.schemaVersion));
    for (const item of rows.libraryItems) {
      const path = 'files/' + item.blobId + '.pdf';
      const check = manifest.entries[path];
      if (
        !expected.delete(path) ||
        check?.bytes !== item.byteLength ||
        (item.contentHash && item.contentHash !== check.sha256)
      )
        throw new BackupError(
          'A Library original does not match its metadata.',
        );
      const blob = await readAsset(path, signal);
      await validatePdf(blob);
      if ((await openPdf(blob, signal)) !== item.pageCount)
        throw new BackupError(
          'A Library PDF has a different page count than its backup record.',
        );
      progress('Checking backup files', ++checked, entries.size);
      const cover = 'files/' + item.blobId + '.webp';
      if (expected.delete(cover)) {
        await validCover(await readAsset(cover, signal));
        progress('Checking backup files', ++checked, entries.size);
      }
    }
    if (expected.size)
      throw new BackupError('The backup contains extra files.');
    signal.throwIfAborted();
    return { manifest, rows, readAsset, close: () => reader.close() };
  } catch (error) {
    await reader.close();
    signal.throwIfAborted();
    if (error instanceof BackupError) throw error;
    if (error instanceof Error && error.message === ERR_UNSAFE_FILENAME)
      throw new BackupError('The archive contains an unsafe file path.');
    throw new BackupError(
      'This backup is damaged or incomplete. Choose another copy.',
    );
  }
}
