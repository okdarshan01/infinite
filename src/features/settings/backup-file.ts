import { loadPdf, readablePdfError } from '../library/pdf-engine';
import { BackupError } from '../../backup/records';

type Picker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

function picker() {
  return (window as Window & { showSaveFilePicker?: Picker })
    .showSaveFilePicker;
}

export const canStreamBackup = () => Boolean(picker());

export async function getBackupDestination() {
  const name =
    'liminal-' + new Date().toISOString().slice(0, 10) + '.liminal.zip';
  const save = picker();
  if (save) {
    try {
      const handle = await save.call(window, {
        suggestedName: name,
        types: [
          {
            description: 'Liminal backup',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
      const output = await handle.createWritable();
      return {
        output,
        finish: async () => {
          await output.close();
        },
        cancel: async () => {
          await output.abort().catch(() => undefined);
        },
      };
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'SecurityError')
        throw error;
      // The picker requires a top-level window and browser permission.
    }
  }
  return {
    output: undefined,
    async finish(blob?: Blob) {
      if (!blob)
        throw new BackupError('The backup file could not be prepared.');
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async cancel() {},
  };
}

export async function validateReaderPdf(blob: Blob, signal: AbortSignal) {
  const bytes = await blob.arrayBuffer();
  signal.throwIfAborted();
  const task = loadPdf(bytes);
  let closing: Promise<void> | undefined;
  function destroy() {
    closing ??= task.destroy().catch(() => undefined);
    return closing;
  }
  signal.addEventListener('abort', destroy, { once: true });
  try {
    return (await task.promise).numPages;
  } catch (error) {
    signal.throwIfAborted();
    throw new BackupError(readablePdfError(error).message);
  } finally {
    signal.removeEventListener('abort', destroy);
    await destroy();
  }
}
