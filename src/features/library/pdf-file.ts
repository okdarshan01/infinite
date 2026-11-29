import { LibraryError, MAX_PDF_BYTES } from './library-domain';

export async function validatePdf(file: {
  size: number;
  slice: (start: number, end: number) => { text: () => Promise<string> };
}) {
  if (file.size > MAX_PDF_BYTES)
    throw new LibraryError(
      'This PDF is larger than 50 MiB. Choose a smaller file.',
    );
  if ((await file.slice(0, 5).text()) !== '%PDF-')
    throw new LibraryError(
      'This file does not begin with a PDF header. Choose an original PDF.',
    );
}

export async function hashPdf(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
