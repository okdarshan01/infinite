/* global caches, self, URL */

self.addEventListener('activate', (event) => {
  // Both exact scopes were used by builds before the rename.
  const previousPaths = ['/infinite/', '/Infinite/'];
  const previousPrefix = 'infinite-precache-v2-';
  event.waitUntil(
    Promise.all(
      previousPaths.map((path) =>
        caches.delete(
          previousPrefix + new URL(path, self.registration.scope).href,
        ),
      ),
    ),
  );
});
