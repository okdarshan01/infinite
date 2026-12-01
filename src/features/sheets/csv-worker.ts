import {
  detectDelimiter,
  detectKinds,
  maxCsvBytes,
  parseDelimited,
} from './delimited';
import { SheetError } from './sheet-domain';

self.addEventListener('message', async (event: MessageEvent<File>) => {
  try {
    const file = event.data;
    if (file.size > maxCsvBytes)
      throw new SheetError('Choose a CSV file of 16 MB or less.');
    const text = await file.text();
    const delimiter = detectDelimiter(text);
    const rows = parseDelimited(text, delimiter);
    if (!rows.length) throw new SheetError('This CSV has no rows to import.');
    const count = Math.max(...rows.map((row) => row.length));
    self.postMessage({
      rows,
      delimiter,
      withHeader: detectKinds(rows.slice(1), count),
      withoutHeader: detectKinds(rows, count),
    });
  } catch (reason) {
    self.postMessage({
      error:
        reason instanceof SheetError
          ? reason.message
          : 'This CSV couldn’t be read.',
    });
  }
});
