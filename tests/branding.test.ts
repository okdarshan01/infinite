import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Match old prose and concatenated code names. The distinct JavaScript Infinity constant is unaffected.
const oldBrand = /infinite/i;
const exceptions = [
  {
    file: 'src/db/workspace-identifiers.ts',
    line: "export const workspaceDatabaseName = 'infinite-workspace';",
    reason:
      'IndexedDB workspaces created by the original app use this exact database name.',
  },
  {
    file: 'src/db/workspace-identifiers.ts',
    line: "export const workspaceWriteLockName = 'infinite-workspace';",
    reason: 'Tabs from both versions must acquire the same write lock.',
  },
  {
    file: 'src/db/workspace-identifiers.ts',
    line: "export const tabDraftPrefix = 'infinite:tab-draft:';",
    reason: 'Existing interrupted note edits must remain recoverable.',
  },
  {
    file: 'public/prune-legacy-precache.js',
    line: "const previousPaths = ['/infinite/', '/Infinite/'];",
    reason:
      'Only the two previously used Pages scopes may be targeted for obsolete cache cleanup.',
  },
  {
    file: 'public/prune-legacy-precache.js',
    line: "const previousPrefix = 'infinite-precache-v2-';",
    reason: 'Deleting the retired precache requires its exact historical key.',
  },
  {
    file: 'src/backup/operations.ts',
    line: "const legacyCachePaths = ['/infinite/', '/Infinite/'];",
    reason: 'Explicit erasure also clears only the two historical app caches.',
  },
  {
    file: 'src/backup/operations.ts',
    line: "const legacyCachePrefix = 'infinite-precache-v2-';",
    reason: 'Historical app caches use the original prefix.',
  },
  {
    file: 'README.md',
    line: 'The project was originally named Infinite. It adopted the name Liminal on 30 November 2026.',
    reason: 'README project history identifies the earlier name once.',
  },
];

it('keeps the retired product name out of shipped files', async () => {
  const paths = ['index.html', 'README.md'];
  for (const directory of ['src', 'public']) {
    const entries = await readdir(join(root, directory), {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (entry.isFile())
        paths.push(relative(root, join(entry.parentPath, entry.name)));
    }
  }

  const offenders = [];
  for (const file of paths.sort()) {
    const path = file.replaceAll('\\', '/');
    if (oldBrand.test(path)) offenders.push(path);
    const body = await readFile(join(root, file));
    if (body.includes(0)) continue; // Binary icons have no product copy.
    for (const [index, line] of body
      .toString('utf8')
      .split(/\r?\n/)
      .entries()) {
      if (!oldBrand.test(line)) continue;
      if (
        exceptions.some(
          (entry) => entry.file === path && entry.line === line.trim(),
        )
      )
        continue;
      // CSS uses the standard keyword to repeat an animation indefinitely.
      if (
        path.endsWith('.css') &&
        /^\s*animation-iteration-count:\s*infinite\s*;\s*$/i.test(line)
      )
        continue;
      offenders.push(path + ':' + (index + 1));
    }
  }
  expect(offenders).toEqual([]);
});
