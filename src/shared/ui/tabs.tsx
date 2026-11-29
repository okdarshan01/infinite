import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './tabs.module.css';

interface Tab {
  id: string;
  label: string;
  panel: ReactNode;
  disabled?: boolean;
  loading?: boolean;
}

export function Tabs({
  label,
  tabs,
  defaultValue,
}: {
  label: string;
  tabs: readonly Tab[];
  defaultValue?: string;
}) {
  const prefix = useId();
  const [value, setValue] = useState(defaultValue);
  const enabled = tabs.filter((tab) => !tab.disabled);
  const selected = enabled.find((tab) => tab.id === value) ?? enabled[0];

  function tabId(id: string) {
    return prefix + '-tab-' + id;
  }

  return (
    <>
      <div role="tablist" aria-label={label} className={styles.list}>
        {tabs.map((tab) => {
          const active = tab.id === selected?.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={active}
              aria-controls={prefix + '-panel-' + tab.id}
              disabled={tab.disabled}
              tabIndex={active ? 0 : -1}
              onClick={() => setValue(tab.id)}
              onKeyDown={(event) => {
                const current = enabled.indexOf(tab);
                const indexes: Record<string, number> = {
                  ArrowRight: (current + 1) % enabled.length,
                  ArrowLeft: (current - 1 + enabled.length) % enabled.length,
                  Home: 0,
                  End: enabled.length - 1,
                };
                const next = enabled[indexes[event.key]];
                if (!next) return;
                event.preventDefault();
                setValue(next.id);
                document.getElementById(tabId(next.id))?.focus();
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={prefix + '-panel-' + tab.id}
          role="tabpanel"
          aria-labelledby={tabId(tab.id)}
          hidden={tab.id !== selected?.id}
          aria-busy={tab.loading || undefined}
          tabIndex={0}
          className={styles.panel}
        >
          {tab.panel}
        </div>
      ))}
    </>
  );
}
