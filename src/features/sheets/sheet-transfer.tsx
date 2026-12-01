import type { Scalar } from './formulas/values';
import { useEffect, useRef, useState } from 'react';
import type { CellKind } from '../../db/models';
import { cellKinds } from '../../db/models';
import { Button, Input } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { exportSheet, maxCsvBytes } from './delimited';
import type { SheetDocument } from './sheet-domain';
import { checkSize, columnLetter, maxRows, SheetError } from './sheet-domain';
import { makeSheet } from './sheet-templates';
import styles from './sheets.module.css';

export const kindLabels: Record<CellKind, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date (YYYY-MM-DD)',
  checkbox: 'Checkbox',
  currency: 'Currency (USD)',
  percent: 'Percent',
};

export function Kinds() {
  return cellKinds.map((kind) => (
    <option key={kind} value={kind}>
      {kindLabels[kind]}
    </option>
  ));
}

type Parsed = {
  rows: string[][];
  delimiter: string;
  withHeader: CellKind[];
  withoutHeader: CellKind[];
};

export function ImportSheet({
  workspaceId,
  close,
  save,
}: {
  workspaceId: string;
  close: () => void;
  save: (title: string, document: SheetDocument) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [header, setHeader] = useState(true);
  const [formulas, setFormulas] = useState(false);
  const [parsed, setParsed] = useState<Parsed>();
  const [override, setOverride] = useState<Record<number, CellKind>>({});
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function load(file?: File) {
    setError('');
    setParsed(undefined);
    setOverride({});
    worker.current?.terminate();
    setBusy(false);
    if (!file) return;
    if (file.size > maxCsvBytes) {
      setError('Choose a CSV file of 16 MB or less.');
      return;
    }
    setTitle(file.name.replace(/\.csv$/i, '').slice(0, 120));
    setBusy(true);
    try {
      const parser = new Worker(new URL('./csv-worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.current = parser;
      parser.onmessage = (event: MessageEvent<Parsed | { error: string }>) => {
        if ('error' in event.data) setError(event.data.error);
        else setParsed(event.data);
        setBusy(false);
        parser.terminate();
      };
      parser.onerror = (event) => {
        event.preventDefault();
        parser.terminate();
        setError('This file couldn’t be read. Try another CSV.');
        setBusy(false);
      };
      parser.postMessage(file);
    } catch {
      setError('CSV import couldn’t start. Reopen this dialog to try again.');
      setBusy(false);
    }
  }

  const data = parsed?.rows.slice(Number(header)) ?? [];
  const headers = header ? (parsed?.rows[0] ?? []) : [];
  const kinds =
    (header ? parsed?.withHeader : parsed?.withoutHeader)?.map(
      (kind, index) => override[index] ?? kind,
    ) ?? [];
  const oversized = data.length > maxRows;
  return (
    <Dialog open title="Import CSV" onClose={close} dismissible={!saving}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          setError('');
          void (async () => {
            try {
              checkSize(Math.max(1, data.length), kinds.length);
              const cleanHeaders = headers.map((name) => {
                if (name.trim().length > 120)
                  throw new SheetError(
                    'A column name can have up to 120 characters.',
                  );
                return name;
              });
              await save(
                title,
                makeSheet(
                  workspaceId,
                  title,
                  data,
                  cleanHeaders,
                  kinds,
                  !formulas,
                ),
              );
            } catch (reason) {
              setError(
                reason instanceof SheetError
                  ? reason.message
                  : 'This sheet couldn’t be imported. Check available storage and try again.',
              );
            } finally {
              setSaving(false);
            }
          })();
        }}
      >
        <Input
          label="CSV file"
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => load(event.target.files?.[0])}
          disabled={saving}
        />
        {busy && <p role="status">Reading CSV…</p>}
        {error && <p role="alert">{error}</p>}
        {parsed && (
          <>
            <Input
              label="Sheet title"
              value={title}
              maxLength={120}
              required
              onChange={(event) => setTitle(event.target.value)}
            />
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={header}
                  onChange={(event) => {
                    setHeader(event.target.checked);
                    setOverride({});
                  }}
                />{' '}
                First row contains column names
              </span>
            </label>
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={formulas}
                  onChange={(event) => setFormulas(event.target.checked)}
                />{' '}
                Treat cells starting with = as formulas
              </span>
            </label>
            <p className={styles.hint}>
              CSV imports keep formula-like text as written unless you choose to
              calculate it.
            </p>
            <p>
              {data.length.toLocaleString()} data rows · {kinds.length} columns
              ·{' '}
              {parsed.delimiter === '\t'
                ? 'Tab'
                : parsed.delimiter === ';'
                  ? 'Semicolon'
                  : 'Comma'}{' '}
              delimiter
            </p>
            {oversized && (
              <p role="alert">
                A sheet can have up to 5,000 data rows. Choose a smaller CSV or
                use the first row as column names.
              </p>
            )}
            <div
              className={styles.preview}
              tabIndex={0}
              role="region"
              aria-label="CSV preview"
            >
              <table>
                <thead>
                  <tr>
                    {kinds.map((kind, index) => (
                      <th key={index} scope="col">
                        <label>
                          {headers[index] || columnLetter(index)}
                          <select
                            aria-label={
                              'Type for column ' + columnLetter(index)
                            }
                            value={kind}
                            onChange={(event) =>
                              setOverride({
                                ...override,
                                [index]: event.target.value as CellKind,
                              })
                            }
                          >
                            <Kinds />
                          </select>
                        </label>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      {kinds.map((_, column) => (
                        <td key={column}>{row[column]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className={styles.actions}>
          <Button
            type="submit"
            disabled={!parsed || oversized || busy || !title.trim()}
            loading={saving}
          >
            Import sheet
          </Button>
          <Button
            variant="secondary"
            type="button"
            disabled={saving}
            onClick={close}
          >
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ExportSheet({
  document,
  values,
  close,
}: {
  document: SheetDocument;
  values?: ReadonlyMap<number, Scalar>;
  close: () => void;
}) {
  const [format, setFormat] = useState<'csv' | 'markdown'>('csv');
  const [mode, setMode] = useState<'values' | 'formulas'>('values');
  const waiting = !values && (format === 'markdown' || mode === 'values');
  const [bom, setBom] = useState(false);
  const [safe, setSafe] = useState(true);
  return (
    <Dialog open title="Export sheet" onClose={close}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (waiting) return;
          const markdown = format === 'markdown';
          const blob = new Blob(
            [exportSheet(document, format, safe, bom, { values, mode })],
            {
              type: markdown
                ? 'text/markdown;charset=utf-8'
                : 'text/csv;charset=utf-8',
            },
          );
          const url = URL.createObjectURL(blob);
          const link = window.document.createElement('a');
          link.href = url;
          link.download =
            document.sheet.title.replace(/[/\\<>:"?*|]/g, '_') +
            (markdown ? '.md' : '.csv');
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          close();
        }}
      >
        <label>
          File format{' '}
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value as typeof format)}
          >
            <option value="csv">CSV</option>
            <option value="markdown">Markdown table</option>
          </select>
        </label>
        {format === 'csv' && (
          <label>
            Formula cells
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as typeof mode)}
            >
              <option value="values">Calculated values</option>
              <option value="formulas">Formulas as text</option>
            </select>
          </label>
        )}
        {format === 'csv' && (
          <label>
            <span>
              <input
                type="checkbox"
                checked={bom}
                onChange={(event) => setBom(event.target.checked)}
              />{' '}
              Add a UTF-8 marker for Excel
            </span>
          </label>
        )}
        <label>
          <span>
            <input
              type="checkbox"
              checked={safe}
              onChange={(event) => setSafe(event.target.checked)}
            />{' '}
            Protect against formulas in other apps
          </span>
        </label>
        <p className={styles.hint}>
          Protection prefixes formula-like values with an apostrophe so other
          spreadsheet apps read them as text. Your sheet stays as you entered
          it.
        </p>
        {waiting && <p role="status">Waiting for calculated values.</p>}
        <Button type="submit" disabled={waiting}>
          Download {format === 'csv' ? 'CSV' : 'Markdown'}
        </Button>
      </form>
    </Dialog>
  );
}
