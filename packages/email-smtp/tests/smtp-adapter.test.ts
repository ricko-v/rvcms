import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSmtpFromEnv, smtpEmailAdapter } from '../src/index.js';

interface ReceivedSmtpMessage {
  mailFrom: string;
  rcptTo: string[];
  data: string;
}

const messages: ReceivedSmtpMessage[] = [];
let server: Server;
let port = 0;

function startMockSmtpServer(): Promise<number> {
  server = createServer((socket: Socket) => {
    socket.write('220 mock.smtp.local ESMTP Ready\r\n');
    let buffer = '';
    let inData = false;
    let current: ReceivedSmtpMessage = { mailFrom: '', rcptTo: [], data: '' };

    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');

      while (true) {
        if (inData) {
          const endIdx = buffer.indexOf('\r\n.\r\n');
          if (endIdx === -1) return;
          current.data = buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;
          messages.push(current);
          current = { mailFrom: '', rcptTo: [], data: '' };
          socket.write('250 2.0.0 OK queued\r\n');
          continue;
        }

        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd === -1) return;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const upper = line.toUpperCase();

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-mock.smtp.local\r\n250 OK\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current.mailFrom = line.slice(10).trim();
          socket.write('250 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.rcptTo.push(line.slice(8).trim());
          socket.write('250 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else if (upper === 'NOOP' || upper === 'RSET') {
          socket.write('250 OK\r\n');
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

beforeAll(async () => {
  port = await startMockSmtpServer();
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  messages.length = 0;
});

describe('@rvcms/email-smtp', () => {
  it('verifies connection and sends email with attachments over real SMTP protocol', async () => {
    const adapter = smtpEmailAdapter({
      host: '127.0.0.1',
      port,
      secure: false,
      defaultFrom: 'rvcms <noreply@rvcms.dev>',
      tls: { rejectUnauthorized: false },
    });

    try {
      expect(await adapter.verify()).toBe(true);

      const res = await adapter.send({
        to: 'user@example.com',
        subject: 'Hello from SMTP',
        text: 'Plain text content',
        html: '<p>HTML content</p>',
        attachments: [
          {
            filename: 'hello.txt',
            content: new TextEncoder().encode('attachment-data'),
            contentType: 'text/plain',
          },
        ],
      });

      expect(res.messageId).toBeTruthy();
      expect(messages.length).toBe(1);
      expect(messages[0]?.mailFrom).toContain('noreply@rvcms.dev');
      expect(messages[0]?.rcptTo[0]).toContain('user@example.com');
      expect(messages[0]?.data).toContain('Subject: Hello from SMTP');
      expect(messages[0]?.data).toContain('hello.txt');
    } finally {
      await adapter.close();
    }
  });

  it('builds adapter from environment variables via createSmtpFromEnv', async () => {
    expect(createSmtpFromEnv({})).toBeNull();

    const adapter = createSmtpFromEnv({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(port),
      SMTP_SECURE: 'false',
      SMTP_FROM: 'CMS <cms@example.com>',
    });
    expect(adapter).not.toBeNull();
    expect(adapter?.provider).toBe('smtp');
    expect(adapter?.defaultFrom).toBe('CMS <cms@example.com>');
    expect(await adapter?.verify()).toBe(true);
    await adapter?.close();
  });
});
