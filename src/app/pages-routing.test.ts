import { expect, it } from 'vitest';
import { pagesRouteAlias } from './pages-routing';

const origin = 'https://example.test';

it('keeps the repository base and moves nested paths, query, and anchors into the app fragment', () => {
  const alias = new URL(origin + '/liminal/library/reader?page=2#passage');
  expect(pagesRouteAlias(alias, '/liminal/')?.href).toBe(
    origin + '/liminal/#/library/reader?page=2#passage',
  );
  expect(
    pagesRouteAlias(new URL(origin + '/liminal/missing'), '/liminal/')?.hash,
  ).toBe('#/missing');
});

it('ignores canonical URLs and paths outside the app base', () => {
  for (const path of [
    '/liminal/#/notes',
    '/liminal/index.html',
    '/elsewhere/path',
  ]) {
    expect(
      pagesRouteAlias(new URL(origin + path), '/liminal/'),
    ).toBeUndefined();
  }
});
