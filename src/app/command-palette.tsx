import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Dialog } from '../shared/ui/dialog';
import { Icon } from '../shared/ui/icons';
import { navigationCommands } from './sections';
import styles from './shell.module.css';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const commands = navigationCommands.filter(({ label }) =>
    label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  function optionId(index: number) {
    return listId + '-' + index;
  }

  function choose(path: string) {
    onClose();
    void navigate(path);
  }

  function changeActive(index: number) {
    setActive(index);
    document
      .getElementById(optionId(index))
      ?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <Dialog title="Command palette" open onClose={onClose} initialFocus={input}>
      <label className={styles.visuallyHidden} htmlFor={listId + '-filter'}>
        Find a section
      </label>
      <input
        ref={input}
        id={listId + '-filter'}
        className={styles.paletteInput}
        value={query}
        placeholder="Find a section"
        role="combobox"
        aria-expanded={commands.length > 0}
        aria-autocomplete="list"
        aria-controls={commands.length ? listId : undefined}
        aria-activedescendant={commands.length ? optionId(active) : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (!commands.length) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const offset = event.key === 'ArrowDown' ? 1 : -1;
            changeActive((active + offset + commands.length) % commands.length);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            choose(commands[active].path);
          }
        }}
      />
      {commands.length > 0 ? (
        <ul
          className={styles.commands}
          id={listId}
          role="listbox"
          aria-label="Workspace sections"
        >
          {commands.map(({ path, label, icon }, index) => (
            <li
              key={path}
              id={optionId(index)}
              role="option"
              aria-selected={active === index}
              onPointerMove={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(path)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.paletteEmpty} role="status">
          No sections match. Try a different name.
        </p>
      )}
    </Dialog>
  );
}
