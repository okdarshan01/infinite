import type { Plugin } from 'vite';
import { appBasePath } from '../../app.config';

export const mockKey = 'synthetic-coach-session';
export const invalidMockKey = 'synthetic-invalid-session';
export const mockReply = 'Choose one small study task and give it ten minutes.';
export const holdMessage = 'Keep this example stream open.';

export function coachMock(): Plugin {
  return {
    name: 'liminal-coach-test-provider',
    configurePreviewServer(server) {
      server.middlewares.use(
        appBasePath + 'coach-test/chat/completions',
        (request, response) => {
          if (request.method !== 'POST' || request.url !== '/') {
            response.writeHead(405).end();
            return;
          }
          response.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          const send = (value: unknown) =>
            response.write('data: ' + JSON.stringify(value) + '\n\n');
          const text = (content: string) =>
            send({ choices: [{ delta: { content } }] });
          if (request.headers.authorization !== 'Bearer ' + mockKey) {
            send({
              error: {
                code: 'invalid_api_key',
                message: request.headers.authorization,
              },
            });
            response.end();
            request.resume();
            return;
          }
          let body = '';
          request.setEncoding('utf8');
          request.on('data', (chunk: string) => {
            body += chunk;
          });
          request.on('end', () => {
            const input = JSON.parse(body) as {
              messages: { content: string }[];
            };
            if (input.messages.at(-1)?.content === holdMessage) {
              text('This is the first part.');
              return;
            }
            if (
              input.messages.at(-1)?.content ===
              'Echo a synthetic secret safely.'
            ) {
              text('Echo: ' + mockKey.slice(0, 13));
              text(mockKey.slice(13));
            } else if (
              input.messages.at(-1)?.content === 'Show a literal HTML example.'
            ) {
              text(
                '<img src="https://unapproved.invalid/logo.png" onerror="alert(1)">',
              );
            } else {
              response.write(': mock ready\n\n');
              text(mockReply);
            }
            response.end('data: [DONE]\n\n');
          });
        },
      );
    },
  };
}
