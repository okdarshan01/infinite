import { useState } from 'react';
import type { RefObject } from 'react';
import { Button, Input } from '../../../shared/ui/controls';
import { Dialog } from '../../../shared/ui/dialog';
import { cellAt, maxCellLength, updateCells } from '../sheet-domain';
import type { CellPosition } from '../sheet-domain';
import type { useSheetSession } from '../use-sheet-session';
import { functions } from './functions';
import { addressText, formulaErrors, isError } from './syntax';
import type { Scalar } from './values';
import { rawInput } from './sheet-values';
import { matchingPair } from './use-formula-editor';
import type { useFormulaEditor } from './use-formula-editor';
import styles from '../sheets.module.css';

export function FormulaBar({
  session,
  point,
  editor,
  value,
  grid,
  available,
}: {
  session: ReturnType<typeof useSheetSession>;
  point: CellPosition;
  editor: ReturnType<typeof useFormulaEditor>;
  value: Scalar | undefined;
  grid: RefObject<HTMLDivElement | null>;
  available: boolean;
}) {
  const [help, setHelp] = useState(false);
  const cell = cellAt(session.doc, point.row, point.column);
  const name = addressText({ ...point, fixedRow: false, fixedColumn: false });
  const { edit, parsed, suggestions, listId, currentChoice } = editor;
  const raw = edit?.raw ?? cell.raw;
  const pair =
    editor.formula && edit ? matchingPair(raw, edit.caret) : undefined;
  const fault =
    edit && editor.formula ? parsed?.fault : isError(value) ? value : undefined;
  return (
    <section className={styles.formulaBar} aria-label="Formula editing">
      <div className={styles.formulaControls}>
        <label className={styles.formulaField}>
          Formula bar <span className={styles.hint}>· {name}</span>
          <textarea
            ref={editor.bar}
            rows={1}
            aria-label="Formula bar"
            value={raw}
            disabled={!available}
            maxLength={maxCellLength}
            aria-autocomplete="list"
            aria-controls={
              edit?.surface === 'bar' && suggestions.length ? listId : undefined
            }
            aria-activedescendant={
              edit?.surface === 'bar' && suggestions.length
                ? listId + '-' + currentChoice
                : undefined
            }
            onFocus={(event) => {
              if (edit?.surface === 'bar') return;
              editor.start(point, 'bar', cell.raw);
              const input = event.currentTarget;
              requestAnimationFrame(() =>
                input.setSelectionRange(input.value.length, input.value.length),
              );
            }}
            onChange={(event) =>
              editor.change(event.target.value, event.target.selectionStart)
            }
            onSelect={(event) =>
              editor.trackCaret(event.currentTarget.selectionStart)
            }
            onBlur={() => {
              if (edit?.surface === 'bar') editor.finish(true);
            }}
            onKeyDown={(event) => {
              if (editor.suggestKey(event)) return;
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault();
                editor.finish(event.key === 'Enter');
                grid.current?.focus();
              }
            }}
          />
        </label>
        <Button variant="secondary" onClick={() => setHelp(true)}>
          Formula help
        </Button>
      </div>
      {suggestions.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Formula suggestions"
          className={styles.suggestions}
        >
          {suggestions.map((name, index) => (
            <li
              key={name}
              id={listId + '-' + index}
              role="option"
              aria-selected={index === currentChoice}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.accept(name)}
            >
              {functions.get(name)?.syntax}
            </li>
          ))}
        </ul>
      )}
      <div className={styles.formulaFeedback}>
        {!pair && !fault && !(cell.literal && cell.raw.startsWith('=')) && (
          <p className={styles.hint}>Start with = to calculate a value.</p>
        )}
        {!edit && cell.literal && cell.raw.startsWith('=') && (
          <Button
            variant="quiet"
            onClick={() =>
              session.apply((doc) =>
                updateCells(doc, [
                  { ...point, cell: { ...cell, ...rawInput(cell.raw) } },
                ]),
              )
            }
          >
            Calculate as formula
          </Button>
        )}
        {pair && (
          <p className={styles.hint}>
            Matching parentheses{' '}
            <code className={styles.formulaPreview}>
              {raw.slice(0, pair[0])}
              <mark>(</mark>
              {raw.slice(pair[0] + 1, pair[1])}
              <mark>)</mark>
              {raw.slice(pair[1] + 1)}
            </code>
          </p>
        )}
        {fault && (
          <p className={styles.formulaError} role="status">
            {fault.error} · {fault.detail ?? formulaErrors[fault.error]}
          </p>
        )}
      </div>
      {help && <FormulaHelp close={() => setHelp(false)} />}
    </section>
  );
}

function FormulaHelp({ close }: { close: () => void }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const results = [...functions].filter(
    ([name, item]) =>
      name.toLowerCase().includes(term) ||
      item.description.toLowerCase().includes(term),
  );
  return (
    <Dialog open title="Formula help" onClose={close}>
      <div className={styles.form}>
        <p>
          Start with =. Use a decimal point in numbers and commas between
          arguments. Add $ before a row or column to lock it when copying.
        </p>
        <Input
          label="Search functions"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {results.length ? (
          <dl className={styles.functionHelp}>
            {results.map(([name, item]) => (
              <div key={name}>
                <dt>
                  <code>{item.syntax}</code>
                </dt>
                <dd>
                  {item.description}
                  <br />
                  <code>{item.example}</code>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p role="status">No functions match your search.</p>
        )}
      </div>
    </Dialog>
  );
}
