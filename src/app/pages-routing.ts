export function pagesRouteAlias(current: URL, base: string): URL | undefined {
  if (!current.pathname.startsWith(base)) return;
  const relativePath = current.pathname.slice(base.length);
  if (!relativePath || relativePath === 'index.html') return;

  const canonical = new URL(base, current.origin);
  canonical.hash = '/' + relativePath + current.search + current.hash;
  return canonical;
}
