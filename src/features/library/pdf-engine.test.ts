import { afterEach, expect, it, vi } from 'vitest';
import { getDocument } from 'pdfjs-dist';
import { loadPdf } from './pdf-engine';

vi.mock('pdfjs-dist', () => ({
  getDocument: vi.fn(),
  GlobalWorkerOptions: {},
  VerbosityLevel: { ERRORS: 0 },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('loads only local bytes with fixed security settings, even if given extra options', () => {
  const bytes = new ArrayBuffer(16);
  Reflect.apply(loadPdf, undefined, [
    bytes,
    { enableScripting: true, enableXfa: true, url: 'https://example.test/' },
  ]);

  expect(getDocument).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      data: bytes,
      enableScripting: false,
      enableXfa: false,
      useWorkerFetch: false,
      disableWorkerRendering: true,
    }),
  );
  const options = vi.mocked(getDocument).mock.calls[0][0];
  expect(options).not.toHaveProperty('url');
  expect(options).not.toHaveProperty('docBaseUrl');
  expect(options).not.toHaveProperty('range');
});

it('loads bundled support files without credentials or redirects and rejects unsafe paths', async () => {
  const fetchAsset = vi
    .fn()
    .mockResolvedValue(new Response(new Uint8Array([3])));
  vi.stubGlobal('fetch', fetchAsset);
  loadPdf(new ArrayBuffer(16));
  const options = vi.mocked(getDocument).mock.calls[0][0]!;
  const Factory = options.BinaryDataFactory as new (paths: typeof options) => {
    fetch(asset: { kind: string; filename: string }): Promise<Uint8Array>;
  };
  const assets = new Factory(options);

  await expect(
    assets.fetch({ kind: 'cMapUrl', filename: 'UniGB-UCS2-H.bcmap' }),
  ).resolves.toEqual(new Uint8Array([3]));
  const base = new URL(import.meta.env.BASE_URL, window.location.origin);
  expect(fetchAsset).toHaveBeenCalledExactlyOnceWith(
    new URL('pdf/cmaps/UniGB-UCS2-H.bcmap', base).href,
    { credentials: 'omit', redirect: 'error' },
  );

  for (const filename of ['../payload', '%2e%2e/x', 'https://example.test/x']) {
    await expect(assets.fetch({ kind: 'cMapUrl', filename })).rejects.toThrow(
      'invalid bundled asset',
    );
  }
  await expect(
    assets.fetch({ kind: 'constructor', filename: 'file' }),
  ).rejects.toThrow('invalid bundled asset');
  expect(fetchAsset).toHaveBeenCalledTimes(1);
});
