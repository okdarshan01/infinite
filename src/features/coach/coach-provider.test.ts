import { describe, expect, it, vi } from 'vitest';
import {
  createCompatibleProvider,
  decodeEvents,
  parseDestination,
  providerFailure,
  redactKey,
} from './coach-provider';
import type { CoachRequest } from './coach-provider';

const destination = parseDestination(
  'https://example.invalid/api/v1/',
  'model/example',
);
const key = 'synthetic-test-key';
const request: CoachRequest = {
  model: destination.model,
  stream: true,
  messages: [{ role: 'user', content: 'Plan a study sprint.' }],
};
const frame = (content: string) =>
  'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\r\n\r\n';
const done = 'data: [DONE]\n\n';
const events = (body: BodyInit) =>
  new Response(body, { headers: { 'content-type': 'text/event-stream' } });

function fragments(text: string) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}

async function collect<T>(events: AsyncIterable<T>) {
  const values: T[] = [];
  for await (const event of events) values.push(event);
  return values;
}

describe('coach transport', () => {
  it('decodes split UTF-8 and CRLF, comments, malformed and role-only frames, and completion', async () => {
    const body = fragments(
      ': heartbeat\r\n\r\ndata: invalid\n\n' +
        'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n' +
        frame('Café 🎓') +
        frame(' next') +
        done,
    );
    await expect(
      collect(decodeEvents(body, new AbortController().signal)),
    ).resolves.toEqual([
      { type: 'text', text: 'Café 🎓' },
      { type: 'text', text: ' next' },
      { type: 'complete' },
    ]);
  });

  it('decodes an SSE event with multiple data lines and CR-only delimiters', async () => {
    const body = fragments(
      'data: {"choices": [\rdata: {"delta": {"content": "Next"}}]}\r\rdata: [DONE]\r\r',
    );
    await expect(
      collect(decodeEvents(body, new AbortController().signal)),
    ).resolves.toEqual([{ type: 'text', text: 'Next' }, { type: 'complete' }]);
  });

  it('surfaces incomplete and oversized payloads', async () => {
    for (const body of [
      frame('partial'),
      'data: ' + 'a'.repeat(65_000),
      done,
    ]) {
      await expect(
        collect(decodeEvents(events(body).body!, new AbortController().signal)),
      ).rejects.toMatchObject({ code: 'stream' });
    }
  });

  it('sends only to the selected destination, with redirects, credentials and referrers blocked', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(events(frame('Ready') + done));
    await collect(
      createCompatibleProvider(destination, fetcher, () => true).stream(
        request,
        key,
        new AbortController().signal,
      ),
    );
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      'https://example.invalid/api/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(request),
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
      }),
    );
    expect(fetcher.mock.calls[0][1]?.body).not.toContain(key);
  });

  it.each([
    ['http://example.invalid/v1', 'valid-model'],
    ['https://u:p@example.invalid/v1', 'valid-model'],
    ['https://example.invalid/v1?secret=yes', 'valid-model'],
    ['https://example.invalid/v1#fragment', 'valid-model'],
    ['https://example.invalid/v1', 'spaces in model'],
    ['https://example.invalid/v1/a%2fb', 'valid-model'],
  ])('rejects an invalid destination %s %s', (url, model) => {
    expect(() => parseDestination(url, model)).toThrow();
  });

  it('sends nothing when offline, already aborted, aimed at a different model, or the body contains the key', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const controller = new AbortController();
    const ready = createCompatibleProvider(destination, fetcher, () => true);
    await expect(
      collect(
        createCompatibleProvider(destination, fetcher, () => false).stream(
          request,
          key,
          controller.signal,
        ),
      ),
    ).rejects.toMatchObject({ code: 'offline' });
    await expect(
      collect(
        ready.stream({ ...request, model: 'wrong' }, key, controller.signal),
      ),
    ).rejects.toMatchObject({ code: 'request' });
    await expect(
      collect(
        ready.stream(
          { ...request, messages: [{ role: 'user', content: key }] },
          key,
          controller.signal,
        ),
      ),
    ).rejects.toMatchObject({ code: 'request' });
    await expect(
      collect(
        createCompatibleProvider(
          parseDestination('https://example.invalid/' + key, request.model),
          fetcher,
          () => true,
        ).stream(request, key, controller.signal),
      ),
    ).rejects.toMatchObject({ code: 'request' });
    controller.abort();
    await expect(
      collect(ready.stream(request, key, controller.signal)),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('aborts the fetch signal and cancels an active stream reader', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame('First')));
      },
      cancel,
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(events(stream));
    const controller = new AbortController();
    const iterator = createCompatibleProvider(destination, fetcher, () => true)
      .stream(request, key, controller.signal)
      [Symbol.asyncIterator]();
    expect((await iterator.next()).value).toEqual({
      type: 'text',
      text: 'First',
    });
    const pending = iterator.next();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'key'],
    [402, 'usage'],
    [429, 'usage'],
    [404, 'model'],
    [413, 'length'],
    [408, 'timeout'],
    [500, 'request'],
  ])('maps HTTP %s to %s', (status, code) =>
    expect(providerFailure(status).code).toBe(code),
  );

  it('maps a provider response without ever surfacing its error body or network exception', async () => {
    const structured = new Response(
      JSON.stringify({
        error: { code: 'context_length_exceeded', message: key },
      }),
      {
        status: 400,
        headers: { 'content-type': 'application/json' },
      },
    );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(structured)
      .mockRejectedValueOnce(new Error(key));
    const provider = createCompatibleProvider(destination, fetcher, () => true);
    await expect(
      collect(provider.stream(request, key, new AbortController().signal)),
    ).rejects.toMatchObject({
      code: 'length',
      message: expect.not.stringContaining(key),
    });
    await expect(
      collect(provider.stream(request, key, new AbortController().signal)),
    ).rejects.toMatchObject({
      code: 'connection',
      message: expect.not.stringContaining(key),
    });
  });

  it('reports a timeout without exposing the transport exception', async () => {
    const clock = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(clock.signal);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      clock.abort();
      throw new Error(key);
    });
    try {
      await expect(
        collect(
          createCompatibleProvider(destination, fetcher, () => true).stream(
            request,
            key,
            new AbortController().signal,
          ),
        ),
      ).rejects.toMatchObject({
        code: 'timeout',
        message: expect.not.stringContaining(key),
      });
    } finally {
      timeout.mockRestore();
    }
  });

  it('redacts a key even when it crosses stream boundaries', () => {
    expect(redactKey('Here ' + key.slice(0, 10), key, true)).toBe('Here ');
    expect(redactKey('Here ' + key + ' now', key, true)).toBe(
      'Here [key removed] now',
    );
    expect(redactKey('Here synthetic', key)).toBe('Here synthetic');
  });
});
