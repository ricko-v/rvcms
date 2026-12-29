import type {
  EmailAdapter,
  EmailMessage,
  EmailSendResult,
} from '@rvcms/core';
import nodemailer, { type Transporter } from 'nodemailer';

export interface SmtpAuthOptions {
  user: string;
  pass: string;
}

export interface SmtpEmailAdapterOptions {
  host: string;
  port?: number;
  secure?: boolean;
  auth?: SmtpAuthOptions;
  defaultFrom?: string;
  tls?: {
    rejectUnauthorized?: boolean;
  };
  pool?: boolean;
  transporter?: Transporter;
}

export class SmtpEmailAdapter implements EmailAdapter {
  public readonly name = 'smtp';
  public readonly provider = 'smtp' as const;
  public readonly defaultFrom?: string;

  private readonly transporter: Transporter;
  private readonly ownsTransporter: boolean;

  constructor(options: SmtpEmailAdapterOptions) {
    this.defaultFrom = options.defaultFrom;
    this.ownsTransporter = !options.transporter;
    const port = options.port ?? 587;
    const secure = options.secure ?? port === 465;

    this.transporter =
      options.transporter ??
      nodemailer.createTransport({
        host: options.host,
        port,
        secure,
        auth: options.auth,
        tls: options.tls,
        pool: options.pool,
      });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const info = await this.transporter.sendMail({
      from: message.from ?? this.defaultFrom,
      to: message.to,
      cc: message.cc,
      bcc: message.bcc,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments?.map((att) => ({
        filename: att.filename,
        content:
          att.content instanceof Uint8Array && !Buffer.isBuffer(att.content)
            ? Buffer.from(att.content)
            : att.content,
        contentType: att.contentType,
      })),
    });

    return {
      messageId: String(info.messageId ?? ''),
      accepted: Array.isArray(info.accepted)
        ? info.accepted.map(String)
        : undefined,
      rejected: Array.isArray(info.rejected)
        ? info.rejected.map(String)
        : undefined,
    };
  }

  async verify(): Promise<boolean> {
    return Boolean(await this.transporter.verify());
  }

  async close(): Promise<void> {
    if (this.ownsTransporter && typeof this.transporter.close === 'function') {
      this.transporter.close();
    }
  }
}

export function smtpEmailAdapter(
  options: SmtpEmailAdapterOptions,
): SmtpEmailAdapter {
  return new SmtpEmailAdapter(options);
}

/**
 * Builds an SmtpEmailAdapter from standard SMTP_* environment variables.
 * Returns null if SMTP_HOST is not configured.
 */
export function createSmtpFromEnv(
  env: Record<string, string | undefined> = process.env,
): SmtpEmailAdapter | null {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;

  const parsedPort = env.SMTP_PORT ? Number(env.SMTP_PORT) : 587;
  const port = Number.isFinite(parsedPort) ? parsedPort : 587;
  const secure =
    env.SMTP_SECURE !== undefined
      ? env.SMTP_SECURE.toLowerCase() === 'true'
      : port === 465;

  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS;

  return smtpEmailAdapter({
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
    defaultFrom: env.SMTP_FROM?.trim() || undefined,
  });
}
