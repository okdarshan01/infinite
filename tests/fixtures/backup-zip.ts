import {
  BlobReader,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js/index-native.js';
import { hashPdf } from '../../src/features/library/pdf-file';
import type { Manifest } from '../../src/backup/archive';

export async function zipParts(file: Blob) {
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const parts = new Map<string, Blob>();
    for (const entry of await reader.getEntries()) {
      if (entry.directory) throw new Error('Expected file entries');
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      await entry.getData(
        new WritableStream<Uint8Array>({
          write(chunk) {
            chunks.push(new Uint8Array(chunk));
          },
        }),
      );
      parts.set(entry.filename, new Blob(chunks));
    }
    return parts;
  } finally {
    await reader.close();
  }
}

export async function makeZip(parts: Map<string, Blob>, level = 0) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const writer = new ZipWriter(
    new WritableStream<Uint8Array>({
      write(chunk) {
        chunks.push(new Uint8Array(chunk));
      },
    }),
    { level, useWebWorkers: false },
  );
  for (const [name, blob] of parts)
    await writer.add(name, new BlobReader(blob));
  await writer.close();
  return new Blob(chunks, { type: 'application/zip' });
}

export async function editManifest(
  parts: Map<string, Blob>,
  edit: (manifest: Manifest) => void,
) {
  const manifest = JSON.parse(
    await parts.get('manifest.json')!.text(),
  ) as Manifest;
  edit(manifest);
  parts.set('manifest.json', new Blob([JSON.stringify(manifest)]));
  return manifest;
}

export async function replaceJson(
  parts: Map<string, Blob>,
  path: string,
  value: unknown,
) {
  const blob = new Blob([JSON.stringify(value)]);
  const bytes = blob.size;
  const sha256 = await hashPdf(await blob.arrayBuffer());
  parts.set(path, blob);
  return editManifest(parts, (manifest) => {
    manifest.entries[path] = { bytes, sha256 };
  });
}
