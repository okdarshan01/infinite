import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/source-serif-4/latin-500.css';
import '@fontsource/source-sans-3/latin-400.css';
import '@fontsource/source-sans-3/latin-600.css';
import './styles/tokens.css';
import './styles/reset.css';
import './styles/base.css';
import { AppRoutes } from './app/routes';
import { pagesRouteAlias } from './app/pages-routing';
import { CoachSessionProvider } from './features/coach/coach-session';
import { SettingsProvider } from './app/settings-context';

const root = document.getElementById('root');

if (root) {
  const canonical = pagesRouteAlias(
    new URL(location.href),
    import.meta.env.BASE_URL,
  );
  if (canonical) history.replaceState(history.state, '', canonical);
  createRoot(root).render(
    <StrictMode>
      <SettingsProvider>
        <CoachSessionProvider>
          <AppRoutes />
        </CoachSessionProvider>
      </SettingsProvider>
    </StrictMode>,
  );
}
