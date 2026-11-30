export type CoachRole = 'system' | 'user' | 'assistant';

export interface CoachRequest {
  model: string;
  stream: true;
  messages: readonly { role: CoachRole; content: string }[];
}

export interface Destination {
  origin: string;
  path: string;
  model: string;
}

export type CoachEvent = { type: 'text'; text: string } | { type: 'complete' };

export interface CoachProvider {
  stream(
    request: CoachRequest,
    key: string,
    signal: AbortSignal,
  ): AsyncIterable<CoachEvent>;
}

type Failure =
  | 'key'
  | 'usage'
  | 'model'
  | 'offline'
  | 'connection'
  | 'timeout'
  | 'length'
  | 'stream'
  | 'request';

const failureMessages: Record<Failure, string> = {
  key: 'The provider rejected this key. Check the session key in Coach settings.',
  usage:
    'The provider reported a usage or credit limit. Check your balance or wait, then try again.',
  model:
    'The provider couldn’t find this model. Check the model name in Coach settings.',
  offline:
    'You’re offline. Reconnect to use chat, or keep writing a local reflection.',
  connection:
    'We couldn’t reach the provider. Check the address, your connection, and whether the provider allows browser requests.',
  timeout:
    'The provider took too long to respond. Try again when you’re ready.',
  length:
    'The provider said this conversation is too long. Shorten the message or remove some context.',
  stream:
    'The reply ended early or was unreadable. Review your message and try again.',
  request:
    'The provider couldn’t complete this request. Check the model and settings, then try again.',
};

export class CoachFailure extends Error {
  constructor(readonly code: Failure) {
    super(failureMessages[code]);
  }
}

export function parseDestination(base: string, model: string): Destination {
  const url = new URL(base.trim());
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[/\w.-]+$/.test(url.pathname) ||
    !/^[\w.:/-]{1,160}$/.test(model.trim())
  )
    throw new Error('Enter an HTTPS API base URL and a valid model name.');
  return {
    origin: url.origin,
    path: url.pathname.replace(/\/+$/, '') + '/chat/completions',
    model: model.trim(),
  };
}

export function destinationUrl(destination: Destination) {
  return destination.origin + destination.path;
}

export function providerFailure(status: number, code?: unknown): CoachFailure {
  if (status === 401 || status === 403 || code === 'invalid_api_key')
    return new CoachFailure('key');
  if ([402, 429].includes(status) || code === 'insufficient_quota')
    return new CoachFailure('usage');
  if (status === 404 || code === 'model_not_found')
    return new CoachFailure('model');
  if (status === 413 || code === 'context_length_exceeded')
    return new CoachFailure('length');
  if (status === 408 || status === 504) return new CoachFailure('timeout');
  return new CoachFailure('request');
}

function sseEvent(data: string): CoachEvent | undefined {
  if (data.trim() === '[DONE]') return { type: 'complete' };
  let payload: {
    choices?: { delta?: { content?: unknown } }[];
    error?: { code?: unknown };
  } | null;
  try {
    payload = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (payload?.error) throw providerFailure(0, payload.error.code);
  const text = payload?.choices?.[0]?.delta?.content;
  if (typeof text === 'string' && text) return { type: 'text', text };
  return undefined;
}

export async function* decodeEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncGenerator<CoachEvent> {
  const reader = body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  let pending = '';
  let fields: string[] = [];
  let eventSize = 0;
  let gotText = false;
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      pending += done
        ? decoder.decode() + '\n\n'
        : decoder.decode(value, { stream: true });
      let start = 0;
      const lineBreaks = /\r\n|\n|\r(?!$)/g;
      for (const match of pending.matchAll(lineBreaks)) {
        const line = pending.slice(start, match.index);
        start = match.index + match[0].length;
        if (line.startsWith('data:') || line === 'data') {
          const field = line.slice(5).replace(/^ /, '');
          eventSize += field.length + 1;
          if (eventSize > 64_000) throw new CoachFailure('stream');
          fields.push(field);
        } else if (!line && fields.length) {
          const event = sseEvent(fields.join('\n'));
          fields = [];
          eventSize = 0;
          if (!event) continue;
          if (event.type === 'complete') {
            if (!gotText) throw new CoachFailure('stream');
            yield event;
            return;
          }
          gotText = true;
          yield event;
        }
      }
      pending = pending.slice(start);
      if (pending.length > 64_000 || done) throw new CoachFailure('stream');
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

async function errorCode(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  try {
    if (!response.headers.get('content-type')?.includes('application/json'))
      return undefined;
    const decoder = new TextDecoder();
    let json = '';
    let bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 8192) return undefined;
      json += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(json + decoder.decode()) as {
      error?: { code?: unknown };
    };
    return body?.error?.code;
  } catch {
    return undefined;
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export function createCompatibleProvider(
  destination: Destination,
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  online = () => navigator.onLine,
): CoachProvider {
  const target = destinationUrl(destination);
  const model = destination.model;
  const url = new URL(target);
  const localMock =
    import.meta.env.MODE === 'coach-test' &&
    url.origin === location.origin &&
    /^[\w:/.-]+\/coach-test\/chat\/completions$/.test(url.pathname);
  if (
    (!localMock && url.protocol !== 'https:') ||
    url.origin !== destination.origin ||
    url.pathname !== destination.path ||
    url.username ||
    url.password ||
    !url.pathname.endsWith('/chat/completions') ||
    !/^[/\w.-]+$/.test(url.pathname)
  )
    throw new CoachFailure('request');
  return {
    async *stream(request, key, signal) {
      signal.throwIfAborted();
      if (!online()) throw new CoachFailure('offline');
      if (
        request.model !== model ||
        !key ||
        target.includes(key) ||
        !request.stream
      )
        throw new CoachFailure('request');
      const body = JSON.stringify(request);
      if (
        body.includes(key) ||
        request.messages.some(({ content }) => content.includes(key))
      ) {
        throw new CoachFailure('request');
      }
      const timeout = AbortSignal.timeout(45_000);
      const requestSignal = AbortSignal.any([signal, timeout]);
      try {
        const response = await fetcher(target, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + key,
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body,
          signal: requestSignal,
          redirect: 'error',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        });
        if (!response.ok)
          throw providerFailure(response.status, await errorCode(response));
        if (
          !response.body ||
          !response.headers.get('content-type')?.includes('text/event-stream')
        ) {
          await response.body?.cancel();
          throw new CoachFailure('stream');
        }
        let size = 0;
        for await (const event of decodeEvents(response.body, requestSignal)) {
          if (event.type === 'text') size += event.text.length;
          if (size > 16_000) throw new CoachFailure('stream');
          yield event;
        }
      } catch (error) {
        signal.throwIfAborted();
        if (timeout.aborted) throw new CoachFailure('timeout');
        if (error instanceof CoachFailure) throw error;
        throw new CoachFailure(online() ? 'connection' : 'offline');
      }
    },
  };
}

export function redactKey(text: string, key: string, streaming = false) {
  if (!key) return text;
  const clean = text.replaceAll(key, '[key removed]');
  // Hide the trailing prefix of a key until the next stream event proves it is ordinary text.
  if (streaming) {
    for (
      let length = Math.min(key.length - 1, clean.length);
      length > 0;
      length--
    ) {
      if (clean.endsWith(key.slice(0, length))) return clean.slice(0, -length);
    }
  }
  return clean;
}
