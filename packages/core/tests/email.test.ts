import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  MemoryDatabaseAdapter,
  ValidationError,
  consoleEmailAdapter,
  createRVCMS,
} from '../src/index.js';

describe('EmailService & ConsoleEmailAdapter', () => {
  it('throws ConfigError when no email adapter is configured', async () => {
    const cms = createRVCMS({ db: new MemoryDatabaseAdapter() });
    await cms.init();

    expect(cms.email.isConfigured()).toBe(false);
    expect(await cms.email.verify()).toBe(false);
    await expect(
      cms.email.send({ to: 'a@example.com', subject: 'Hi', text: 'Body' }),
    ).rejects.toThrow(ConfigError);
  });

  it('validates and sends emails, test emails, and user invites via ConsoleEmailAdapter', async () => {
    const logs: string[] = [];
    const email = consoleEmailAdapter({
      defaultFrom: 'RVCMS <no-reply@rvcms.dev>',
      logger: (line) => logs.push(line),
    });

    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      email,
    });
    await cms.init();

    expect(cms.email.isConfigured()).toBe(true);
    expect(await cms.email.verify()).toBe(true);

    await expect(
      cms.email.send({ to: '', subject: '', text: '' }),
    ).rejects.toThrow(ValidationError);

    const res = await cms.email.sendTestEmail('admin@rvcms.dev', 'RVCMS Test');
    expect(res.messageId).toBeTruthy();
    expect(res.accepted).toEqual(['admin@rvcms.dev']);

    await cms.email.sendUserInvite({
      to: 'editor@rvcms.dev',
      name: 'Budi',
      role: 'editor',
      loginUrl: 'http://localhost:3000/admin',
    });

    expect(email.sent.length).toBe(2);
    expect(email.sent[0]?.from).toBe('RVCMS <no-reply@rvcms.dev>');
    expect(email.sent[0]?.subject).toContain('Test Email Connection');
    expect(email.sent[1]?.subject).toBe('Welcome to rvcms');
    expect(email.sent[1]?.html).toContain('http://localhost:3000/admin');
    expect(logs.length).toBe(2);
  });
});
