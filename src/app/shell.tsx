import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router';
import { settingsRepository } from '../db/instance';
import { Button, IconButton } from '../shared/ui/controls';
import { Dialog } from '../shared/ui/dialog';
import { ErrorBoundary } from '../shared/ui/error-boundary';
import { Icon } from '../shared/ui/icons';
import { Menu } from '../shared/ui/menu';
import { EmptyState, Logo } from '../shared/ui/surfaces';
import { Tooltip } from '../shared/ui/tooltip';
import { useToast } from '../shared/ui/toast';
import { CommandPalette } from './command-palette';
import { flushPendingEdits } from './pending-edits';
import {
  getRouteLabel,
  isWorkspaceRoute,
  settingsSection,
  workspaceSections,
} from './sections';
import { useSettings } from './settings-context';
import { themeOptions } from './theme';
import styles from './shell.module.css';

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Workspace" className={styles.nav}>
      <ul>
        {workspaceSections.map(({ path, label, icon }) => (
          <li key={path}>
            {path === '/sheets/all' &&
            /^\/sheets\/[^/]+\/?$/i.test(pathname) &&
            getRouteLabel(pathname) === 'Sheet' ? (
              <Link to={path} onClick={onNavigate} aria-current="location">
                <Icon name={icon} />
                <span className={styles.navText}>{label}</span>
              </Link>
            ) : (
              <NavLink to={path} onClick={onNavigate}>
                <Icon name={icon} />
                <span className={styles.navText}>{label}</span>
              </NavLink>
            )}
          </li>
        ))}
      </ul>
      <div className={styles.settingsNav}>
        <NavLink to={settingsSection.path} onClick={onNavigate}>
          <Icon name={settingsSection.icon} />
          <span className={styles.navText}>{settingsSection.label}</span>
        </NavLink>
      </div>
    </nav>
  );
}

export function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { workspace, device } = useSettings();
  const showToast = useToast();
  const [compact, setCompact] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const main = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const label = getRouteLabel(location.pathname);
  const ready =
    workspace.onboarded ||
    label === 'Page not found' ||
    location.pathname.toLowerCase().replace(/\/$/, '') === '/settings/backup';
  const lastPath = useRef<string>(null);
  const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent)
    ? '⌘ K'
    : 'Ctrl K';

  useLayoutEffect(() => {
    if (!ready) return;
    document.title = label + ' · Liminal';
    if (lastPath.current !== null && lastPath.current !== location.pathname)
      pageHeading.current?.focus();
    lastPath.current = location.pathname;
  }, [label, location.pathname, ready]);

  useEffect(() => {
    if (!ready) return;
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === 'k' &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        setDrawer(false);
        setPalette((open) => !open);
      }
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, [ready]);

  if (!ready) {
    const returnTo = isWorkspaceRoute(location.pathname)
      ? location.pathname + location.search
      : undefined;
    return <Navigate to="/onboarding" replace state={{ returnTo }} />;
  }

  return (
    <div
      className={styles.shell}
      data-compact={compact || undefined}
      onClickCapture={(event) => {
        if (
          !/^\/(?:notes|sheets)\/[^/]+\/?$/i.test(location.pathname) ||
          !(event.target instanceof Element) ||
          event.button ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        const hash = event.target.closest('a')?.hash;
        if (!hash?.startsWith('#/')) return;
        event.preventDefault();
        event.stopPropagation();
        void flushPendingEdits().then((saved) => {
          if (
            !saved &&
            location.pathname.startsWith('/sheets/') &&
            location.pathname !== '/sheets/all'
          )
            return;
          setDrawer(false);
          void navigate(hash.slice(1));
        });
      }}
    >
      <a
        href="#main-content"
        className={styles.skip}
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className={styles.sidebar}>
        <Link to="/" className={styles.brand} aria-label="Liminal">
          <span className={styles.fullBrand}>
            <Logo />
          </span>
          <span className={styles.compactBrand}>
            <Logo markOnly />
          </span>
        </Link>
        <Navigation />
        <div className={styles.local}>
          <Icon name="lock" size={16} />{' '}
          <span className={styles.navText}>Stored on this device</span>
        </div>
      </aside>
      <div className={styles.workspace}>
        <header className={styles.topbar}>
          <IconButton
            label="Open navigation"
            className={styles.mobileToggle}
            aria-haspopup="dialog"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <Icon name="menu" />
          </IconButton>
          <IconButton
            label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            className={styles.tabletToggle}
            aria-expanded={!compact}
            onClick={() => setCompact((value) => !value)}
          >
            <Icon name="menu" />
          </IconButton>
          <h1 ref={pageHeading} tabIndex={-1}>
            {label}
          </h1>
          <div className={styles.tools}>
            <Tooltip text="Find a workspace section">
              {(id) => (
                <>
                  <button
                    className={styles.search}
                    aria-label="Search and commands"
                    aria-describedby={id}
                    aria-haspopup="dialog"
                    aria-keyshortcuts="Control+K Meta+K"
                    type="button"
                    onClick={() => setPalette(true)}
                  >
                    <Icon name="search" size={18} />
                    <span>Search</span>
                  </button>
                  <kbd className={styles.shortcut} aria-hidden="true">
                    {shortcut}
                  </kbd>
                </>
              )}
            </Tooltip>
            <Menu
              label="Theme"
              icon={
                <Icon
                  name={
                    device.theme === 'light'
                      ? 'sun'
                      : device.theme === 'dark'
                        ? 'moon'
                        : 'system'
                  }
                />
              }
              items={themeOptions.map(({ value, label: name }) => ({
                id: value,
                label: name,
                checked: device.theme === value,
                onSelect: () => {
                  void settingsRepository.setTheme(value).catch(() =>
                    showToast({
                      kind: 'error',
                      message: 'Liminal couldn’t save your theme. Try again.',
                    }),
                  );
                },
              }))}
            />
          </div>
        </header>
        <main
          className={styles.content}
          ref={main}
          id="main-content"
          tabIndex={-1}
          aria-label={label}
        >
          <ErrorBoundary
            key={
              /^\/notes(?:\/|$)/i.test(location.pathname)
                ? '/notes'
                : location.pathname
            }
            fallback={(retry) => (
              <EmptyState
                title="This page couldn’t open"
                description="Try opening it again. Your other workspace pages are still available."
                icon={<Icon name="info" />}
                action={<Button onClick={retry}>Try again</Button>}
              />
            )}
          >
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <Dialog
        title="Workspace navigation"
        open={drawer}
        onClose={() => setDrawer(false)}
      >
        <Navigation onNavigate={() => setDrawer(false)} />
      </Dialog>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
