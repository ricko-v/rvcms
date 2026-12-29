import type {
  EmailAdapter,
  EmailMessage,
  EmailSendResult,
} from '../types/adapters.js';

export interface ConsoleEmailAdapterOptions {
  defaultFrom?: string;
  silent?: boolean;
  logger?: (line: string) => void;
}

export interface RecordedEmailMessage extends EmailMessage {
  messageId: string;
  sentAt: string;
}

let counter = 0;

function nextMessageId(): string {
  counter += 1;
  return `<console-${Date.now()}-${counter}@rvcms.local>`;
}

/**
 * Development EmailAdapter that records outgoing messages in memory
 * and logs them to console without needing an external SMTP server.
 */
export class ConsoleEmailAdapter implements EmailAdapter {
  public readonly name = 'console';
  public readonly provider = 'console' as const;
  public readonly defaultFrom?: string;
  public readonly sent: RecordedEmailMessage[] = [];

  private readonly silent: boolean;
  private readonly logger: (line: string) => void;

  constructor(options: ConsoleEmailAdapterOptions = {}) {
    this.defaultFrom = options.defaultFrom ?? 'rvcms <noreply@rvcms.local>';
    this.silent = options.silent ?? false;
    this.logger = options.logger ?? ((line) => console.info(line));
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const messageId = nextMessageId();
    const accepted = Array.isArray(message.to) ? message.to : [message.to];
    const recorded: RecordedEmailMessage = {
      ...message,
      from: message.from ?? this.defaultFrom,
      messageId,
      sentAt: new Date().toISOString(),
    };
    this.sent.push(recorded);

    if (!this.silent) {
      this.logger(
        `[rvcms:email:console] to=${accepted.join(',')} subject="${message.subject}" id=${messageId}`,
      );
    }

    return { messageId, accepted, rejected: [] };
  }

  async verify(): Promise<boolean> {
    return true;
  }
}

export function consoleEmailAdapter(
  options?: ConsoleEmailAdapterOptions,
): ConsoleEmailAdapter {
  return new ConsoleEmailAdapter(options);
}
