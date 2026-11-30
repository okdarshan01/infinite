import {
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  VerbosityLevel,
} from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { hasErrorName, LibraryError } from './library-domain';
import { hashPdf, validatePdf } from './pdf-file';
import type { PreparedPdf } from './library-repository';

GlobalWorkerOptions.workerSrc = workerUrl;

class LocalPdfAssets {
  private readonly paths: ReadonlyMap<string, string>;

  constructor({
    cMapUrl,
    standardFontDataUrl,
    wasmUrl,
  }: {
    cMapUrl: string;
    standardFontDataUrl: string;
    wasmUrl: string;
  }) {
    this.paths = new Map([
      ['cMapUrl', cMapUrl],
      ['standardFontDataUrl', standardFontDataUrl],
      ['wasmUrl', wasmUrl],
    ]);
  }

  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const path = this.paths.get(kind);
    if (!path || !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(filename))
      throw new Error('PDF.js requested an invalid bundled asset.');

    const response = await fetch(path + filename, {
      credentials: 'omit',
      redirect: 'error',
    });
    if (!response.ok) throw new Error('A bundled PDF asset is missing.');
    return new Uint8Array(await response.arrayBuffer());
  }
}

export function loadPdf(bytes: ArrayBuffer) {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin);
  const options = {
    data: bytes,
    // This is a viewer setting. The core parser ignores it; Liminal never creates
    // a viewer scripting manager or ships the PDF scripting sandbox.
    enableScripting: false,
    cMapUrl: new URL('pdf/cmaps/', base).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('pdf/standard_fonts/', base).href,
    enableXfa: false,
    wasmUrl: new URL('pdf/wasm/', base).href,
    iccUrl: new URL('pdf/iccs/', base).href,
    // Fetch support files through the page CSP and reject PDF-supplied URLs.
    // PDF.js resolves its fixed-name ICC profile and decoder fallbacks locally.
    useWorkerFetch: false,
    BinaryDataFactory: LocalPdfAssets,
    disableWorkerRendering: true,
    useSystemFonts: false,
    stopAtErrors: true,
    verbosity: VerbosityLevel.ERRORS,
    maxImageSize: 16_000_000,
  };
  return getDocument(options);
}

export function readablePdfError(error: unknown): LibraryError {
  if (error instanceof LibraryError) return error;
  if (hasErrorName(error, 'PasswordException'))
    return new LibraryError(
      'This PDF is password-protected. Choose an unencrypted copy.',
    );
  return new LibraryError(
    'We couldn’t open this PDF. Try an unencrypted PDF from its original source.',
  );
}

export function pageRender(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  pixelRatio: number,
) {
  const viewport = page.getViewport({ scale });
  const ratio = Math.min(
    pixelRatio,
    4096 / Math.max(viewport.width, viewport.height),
    Math.sqrt(3_000_000 / (viewport.width * viewport.height)),
  );
  canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
  canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
  return page.render({
    canvas,
    viewport,
    transform: [ratio, 0, 0, ratio, 0, 0],
    annotationMode: AnnotationMode.DISABLE,
    background: 'white',
  });
}

export async function thumbnail(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  signal: AbortSignal,
  releasePage = false,
) {
  const page = await pdf.getPage(pageNumber);
  signal.throwIfAborted();
  const viewport = page.getViewport({ scale: 1 });
  const canvas = document.createElement('canvas');
  const task = pageRender(
    page,
    canvas,
    180 / Math.max(viewport.width, viewport.height),
    1,
  );
  function cancel() {
    task.cancel();
  }
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    return await new Promise<Blob | undefined>((resolve) =>
      canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/webp', 0.8),
    );
  } finally {
    signal.removeEventListener('abort', cancel);
    canvas.width = canvas.height = 0;
    if (releasePage) page.cleanup();
  }
}

function label(value: unknown, length: number) {
  return typeof value === 'string'
    ? value
        .replace(/\p{Cc}/gu, ' ')
        .trim()
        .slice(0, length)
    : '';
}

export async function preparePdf(
  file: File,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
  checkHash: (hash: string) => Promise<void>,
): Promise<PreparedPdf> {
  await validatePdf(file);
  signal.throwIfAborted();
  const bytes = await file.arrayBuffer();
  onProgress(20);
  const contentHash = await hashPdf(bytes);
  signal.throwIfAborted();
  await checkHash(contentHash);
  signal.throwIfAborted();
  onProgress(45);
  const task = loadPdf(bytes);
  let closing: Promise<void> | undefined;
  const close = () => (closing ??= task.destroy().catch(() => undefined));
  const abort = () => {
    void close();
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await task.promise;
    const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
    signal.throwIfAborted();
    onProgress(65);
    const coverThumbnail = await thumbnail(pdf, 1, signal, true);
    onProgress(90);
    const metadata = info as Record<string, unknown>;
    return {
      file,
      originalFilename: file.name,
      contentHash,
      coverThumbnail,
      pageCount: pdf.numPages,
      title:
        label(metadata.Title, 300) ||
        label(file.name.replace(/\.pdf$/i, ''), 300) ||
        'Untitled PDF',
      author: label(metadata.Author, 200) || undefined,
    };
  } catch (error) {
    signal.throwIfAborted();
    throw readablePdfError(error);
  } finally {
    signal.removeEventListener('abort', abort);
    await close();
  }
}
