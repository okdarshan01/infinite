import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { IconButton } from './controls';
import styles from './overlay.module.css';

interface MenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  checked?: boolean;
  disabled?: boolean;
}

export function Menu({
  label,
  icon,
  items,
}: {
  label: string;
  icon: ReactNode;
  items: readonly MenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<'first' | 'last'>('first');
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const options = list.current?.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    );
    const target =
      initial === 'first' ? options?.[0] : options?.[options.length - 1];
    (target ?? list.current)?.focus();

    const dismissOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open, initial]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={container}
      className={styles.menuRoot}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <IconButton
        ref={trigger}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setInitial('first');
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setInitial(event.key === 'ArrowDown' ? 'first' : 'last');
            setOpen(true);
          }
        }}
      >
        {icon}
      </IconButton>
      {open && (
        <div
          role="menu"
          aria-label={label}
          tabIndex={-1}
          id={menuId}
          ref={list}
          className={styles.menu}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
              return;
            }
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
              return;
            event.preventDefault();
            const options = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                'button:not(:disabled)',
              ),
            );
            const current = options.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const target = {
              ArrowDown: (current + 1) % options.length,
              ArrowUp: (current - 1 + options.length) % options.length,
              Home: 0,
              End: options.length - 1,
            }[event.key];
            options[target ?? 0]?.focus();
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              tabIndex={-1}
              disabled={item.disabled}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.label}
              {item.checked && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
