import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { cellAt, updateCells, maxCellLength } from '../sheet-domain';
import type { CellPosition } from '../sheet-domain';
import type { useSheetSession } from '../use-sheet-session';
import { functions } from './functions';
import { addressText, parseFormula } from './syntax';
import { rawInput } from './sheet-values';

type Surface = 'grid' | 'bar';
type Draft = {
  point: CellPosition;
  raw: string;
  surface: Surface;
  caret: number;
};
type Pick = { anchor: CellPosition; from: number; to: number };

const address = (point: CellPosition) =>
  addressText({ ...point, fixedColumn: false, fixedRow: false });

export function matchingPair(
  raw: string,
  caret: number,
): readonly [number, number] | undefined {
  const at = /[()]/.test(raw[caret - 1] ?? '') ? caret - 1 : caret;
  if (!/[()]/.test(raw[at] ?? '')) return;
  const stack: number[] = [];
  let quoted = false;
  for (let index = 0; index < raw.length; index++) {
    const char = raw[index];
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === '(') stack.push(index);
    if (char === ')') {
      const first = stack.pop();
      if (first !== undefined && (first === at || index === at))
        return [first, index] as const;
    }
  }
  return undefined;
}

export function useFormulaEditor(session: ReturnType<typeof useSheetSession>) {
  const [edit, setEdit] = useState<Draft>();
  const [choice, setChoice] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const pick = useRef<Pick | undefined>(undefined);
  const bar = useRef<HTMLTextAreaElement>(null);
  const inline = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const surface = edit?.surface;
  const formula = edit?.raw.startsWith('=') ?? false;
  const parsed = formula && edit ? parseFormula(edit.raw) : undefined;
  const prefix =
    formula && edit
      ? /(?:^|[^A-Za-z0-9_$])([A-Za-z]+)$/.exec(
          edit.raw.slice(0, edit.caret),
        )?.[1]
      : undefined;
  const suggestions =
    prefix && !dismissed
      ? [...functions.keys()]
          .filter((name) => name.startsWith(prefix.toUpperCase()))
          .slice(0, 6)
      : [];
  const currentChoice = Math.min(choice, suggestions.length - 1);

  useLayoutEffect(() => {
    if (surface === 'grid') {
      const input = inline.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    }
  }, [surface]);

  function checkpoint(point: CellPosition, raw: string) {
    const cell = cellAt(session.doc, point.row, point.column);
    session.changePreview(
      raw === cell.raw
        ? null
        : updateCells(session.doc, [
            { ...point, cell: { ...cell, ...rawInput(raw) } },
          ]),
    );
  }

  function start(
    point: CellPosition,
    surface: Surface,
    raw = cellAt(session.doc, point.row, point.column).raw,
  ) {
    pick.current = undefined;
    setDismissed(false);
    setChoice(0);
    setEdit({ point, surface, raw, caret: raw.length });
    checkpoint(point, raw);
  }

  function change(raw: string, caret: number, keepPick = false) {
    if (!edit || raw.length > maxCellLength) return;
    if (!keepPick) pick.current = undefined;
    setDismissed(false);
    setChoice(0);
    setEdit({ ...edit, raw, caret });
    checkpoint(edit.point, raw);
  }

  function finish(save: boolean) {
    setEdit(undefined);
    pick.current = undefined;
    if (save) {
      session.commitPreview();
      void session.flush();
    } else session.changePreview(null);
  }

  function input() {
    return surface === 'bar' ? bar.current : inline.current;
  }

  function replace(from: number, to: number, text: string, keepPick = false) {
    if (!edit) return;
    const next = edit.raw.slice(0, from) + text + edit.raw.slice(to);
    const caret = from + text.length;
    change(next, caret, keepPick);
    const element = input();
    if (element) {
      element.focus({ preventScroll: true });
      requestAnimationFrame(() => element.setSelectionRange(caret, caret));
    }
  }

  function insertReference(point: CellPosition, extend: boolean) {
    if (!edit || !formula) return false;
    const element = input();
    const prior = pick.current;
    const from = prior?.from ?? element?.selectionStart ?? edit.caret;
    const to = prior?.to ?? element?.selectionEnd ?? edit.caret;
    const anchor = extend && prior ? prior.anchor : point;
    const text =
      address(anchor) +
      (anchor.row !== point.row || anchor.column !== point.column
        ? ':' + address(point)
        : '');
    pick.current = { anchor, from, to: from + text.length };
    replace(from, to, text, true);
    return true;
  }

  function accept(name: string) {
    if (!edit || !prefix) return;
    const nameEnd =
      /^[A-Za-z]*/.exec(edit.raw.slice(edit.caret))?.[0].length ?? 0;
    const to = edit.caret + nameEnd;
    const next = edit.raw[to] === '(' ? name : name + '(';
    replace(edit.caret - prefix.length, to, next);
    setDismissed(true);
  }

  function suggestKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!suggestions.length) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setChoice(
        (currentChoice + direction + suggestions.length) % suggestions.length,
      );
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      accept(suggestions[currentChoice]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDismissed(true);
    } else return false;
    return true;
  }

  function trackCaret(caret: number) {
    if (edit && edit.caret !== caret) {
      if (pick.current?.to !== caret) pick.current = undefined;
      setEdit({ ...edit, caret });
    }
  }

  return {
    edit,
    formula,
    parsed,
    bar,
    inline,
    start,
    change,
    finish,
    trackCaret,
    insertReference,
    suggestKey,
    suggestions,
    accept,
    listId,
    currentChoice,
  };
}
